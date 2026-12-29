// Запускает old-clients.sh: каталог с кодом тегов и сами теги, последний — тот, что пишет данные.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectErr, expectOk, TEST_NOW, testUuid } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import type * as nowClient from '../../../../connect/src/consumer.fixture';
import * as nowService from '../../../../connect/src/live-service.fixture';

type Kit = typeof nowClient & typeof nowService;
type Row = { uuid: string; stages: object[]; dropped: object[] };

const [out = '', ...tags] = Bun.argv.slice(2);
const kitOf = async (tag: string): Promise<Kit> => ({
  ...(await import(`${out}/${tag}/connect/src/consumer.fixture.ts`)),
  ...(await import(`${out}/${tag}/connect/src/live-service.fixture.ts`)),
});
const kits = new Map<string, Kit>();
for (const tag of tags) kits.set(tag, await kitOf(tag));
const writer = [...kits.values()].at(-1) as Kit;

const [ANNA, BORIS] = [testUuid(1), testUuid(2)];
const people = [
  person({ uuid: ANNA, name: 'Анна', telegramId: 1 }),
  person({ uuid: BORIS, name: 'Борис', telegramId: 2 }),
];
const basis = 'проба';
const SCHOOL = 'open-school';
const PAST = testUuid('past');
const dir = mkdtempSync(join(tmpdir(), 'polis-old-clients-'));
let failed = 0;
const check = (what: string, isRight: boolean) => {
  console.log(`  ${isRight ? 'да ' : 'НЕТ'} ${what}`);
  if (!isRight) failed += 1;
};

const day = '2025-05-04';
const lesson = { key: 'l1', text: 'Урок', from: day, to: day, outcome: 'done' };
/** Прошлая цель школы, как её переносили. */
const pastGoal = (polisId: string) => ({
  ...{ projectId: PAST, polisId, name: 'Учёба', result: 'Есть', day },
  ...{ managerId: ANNA, personId: BORIS, kind: 'study.lesson' },
  lessons: [lesson],
  closed: { outcome: 'completed', day, words: 'Сдан' },
});

/** Все девять видов записей о стадиях, работа на стадии и прошлая цель. */
async function fill() {
  const service = new writer.LiveService(dir, { people });
  try {
    const act = async <T>(uc: string, input: object, module = 'projects') =>
      (await service.act(ANNA, uc, input, module)) as T;
    const register = async (more: object) => {
      const input = { leaderId: ANNA, basis, ...more };
      const made = await act<{ polisId: string }>(
        'registerPolis',
        input,
        'polis',
      );
      const { polisId } = made;
      const member = { polisId, personId: BORIS, voice: false, basis };
      await act('acceptMember', member, 'polis');
      return polisId;
    };
    const polisId = await register({ name: 'Студия' });
    const { projectId } = await act<{ projectId: string }>('createProject', {
      ...{ polisId, name: 'Сайт', result: 'Есть', managerId: ANNA },
    });
    const text = { result: 'Есть', check: 'Да' };
    for (const name of ['Замысел', 'Макет', 'Код', 'Лишняя'])
      await act('addStage', { projectId, name, ...text });
    const first = { projectId, stage: 1 };
    const sent = { ...first, ready: 'Готов', where: 'Там' };
    await act('startStage', first);
    await act('submitStage', sent);
    await act('returnStage', { ...first, words: 'Не то', basis: 'own' });
    await act('submitStage', sent);
    await act('acceptStage', { ...first, words: 'Да', basis: 'own' });
    await act('changeStage', { projectId, stage: 3, name: 'Вёрстка' });
    const due = { projectId, stage: 3, reason: basis };
    await act('moveStageDue', { ...due, due: '2027-03-01' });
    await act('splitStage', {
      ...{ projectId, stage: 3, reason: basis },
      parts: ['Шапка', 'Подвал'].map((name) => ({ name, ...text })),
    });
    await act('removeStage', { projectId, stage: 4, reason: basis });
    await act('startStage', { projectId, stage: 2 });

    const minute = (n: number) => TEST_NOW + n * 60_000;
    const row = (at: number, fields: object) =>
      `${JSON.stringify({
        ...{ uuid: `строка-${at}`, cwd: '/w/site', ...fields },
        timestamp: new Date(at).toISOString(),
      })}\n`;
    const human = { type: 'user', origin: { kind: 'human' } };
    const input = { file_path: '/w/site/a.ts' };
    const edit = [{ type: 'tool_use', name: 'Edit', input }];
    const said = [
      row(minute(1), { ...human, message: { content: 'сделай' } }),
      row(minute(11), { type: 'assistant', message: { content: edit } }),
      row(minute(60), { ...human, message: { content: 'спасибо' } }),
    ].join('');
    const part = {
      ...{ agent: 'claude-code', session: 's-1', file: 's-1.jsonl' },
      projects: [{ dir: '/w/site', project: 'Студия/Сайт' }],
    };
    const send = (one: object) =>
      service.act(BORIS, 'acceptSessionPart', one, 'artifacts');
    const { next } = (await send({ ...part, from: 0, text: said })) as {
      next: number;
    };
    service.setNow(minute(180));
    await send({ ...part, from: next, text: '' });
    await service.recordWork();

    const flow = await register({ name: 'Поток', ownerApp: SCHOOL });
    const school = writer.consumer({ url: service.url, app: SCHOOL });
    expectOk(await school.alone('projects', 'importGoal', pastGoal(flow)));
    return { polisId, projectId, flow };
  } finally {
    await service.down();
  }
}

/** Стадии ушли из проекта, как после переноса; записи о них остались. */
async function emptyPlan(projectId: string) {
  const file = Bun.file(join(dir, 'projects.project.json'));
  const rows = (await file.json()) as Row[];
  const moved = rows.map((row) =>
    row.uuid === projectId ? { ...row, stages: [], dropped: [] } : row,
  );
  await file.write(JSON.stringify(moved));
}

const STAGE_KINDS = [
  ...['stageAdded', 'stageChanged', 'stageDueMoved', 'stageSplit'],
  ...['stageRemoved', 'stageStarted', 'stageSubmitted', 'stageAccepted'],
  'stageReturned',
];

try {
  const { polisId, projectId, flow } = await fill();
  await emptyPlan(projectId);
  for (const [tag, client] of kits) {
    console.log(`клиент ${tag}, сервис нынешний`);
    const service = new nowService.LiveService(dir, { people });
    try {
      const app = client.consumer({ url: service.url, app: SCHOOL });
      const project = expectOk(await app.project(projectId));
      const { stages, dropped, progress } = project;
      check(
        `getProject: пустые stages, dropped, progress — ${JSON.stringify(progress)}`,
        stages.length === 0 && dropped.length === 0 && progress.total === 0,
      );
      check(
        'listProjects открывается',
        expectOk(await app.projects(polisId)).length === 1,
      );
      const { records } = expectOk(await app.history(projectId));
      const kinds = new Set<string>(records.map(({ kind }) => kind));
      check(
        `getHistory: все девять видов о стадиях, записей ${records.length}`,
        STAGE_KINDS.every((kind) => kinds.has(kind)),
      );
      const work = expectOk(await app.projectWork(projectId));
      check(
        `getProjectWork: время ${JSON.stringify(work.time)}`,
        JSON.stringify(work).includes('Форма заказа'),
      );

      const past = expectOk(await app.project(PAST));
      check(
        'прошлая цель школы читается, с днями',
        past.state === 'completed' && past.closed?.happened?.day === day,
      );
      expectOk(await app.history(PAST));
      const input = pastGoal(flow);
      const gone = await app.alone('projects', 'importGoal', input);
      const { code } = expectErr(gone, 'OPERATION_NOT_FOUND');
      check(`importGoal — ${code}`, code === 'OPERATION_NOT_FOUND');
      const goal = {
        ...{ projectId: testUuid(tag), polisId: flow, name: `Вера ${tag}` },
        ...{ result: 'Есть', managerId: ANNA },
      };
      expectOk(await app.alone('projects', 'createProject', goal));
      const about = { kind: 'study.lesson', key: tag };
      const task = {
        ...{ ...about, text: 'Урок', refs: {}, personIds: [BORIS] },
        ...{ polisId: flow, goalId: goal.projectId },
      };
      expectOk(await app.alone('projects', 'openAppTask', task));
      const end = { ...about, outcome: 'done' };
      expectOk(await app.alone('projects', 'closeAppTask', end));
      const done = { projectId: goal.projectId, words: 'Сдан' };
      expectOk(await app.alone('projects', 'completeProject', done));
      check('живая учёба: цель, урок, закрытие', true);

      // Как живёт школа: учебный проект стоит внутри цели студента.
      const outer = testUuid(`студент ${tag}`);
      const inner = testUuid(`проект ${tag}`);
      const student = { ...goal, projectId: outer, name: `Олег ${tag}` };
      expectOk(await app.alone('projects', 'createProject', student));
      const nested = { goalId: outer, projectId: inner, name: 'Проект 1' };
      const added = { ...nested, result: 'Есть', managerId: ANNA };
      expectOk(await app.alone('projects', 'addGoal', added));
      expectOk(await app.alone('projects', 'startGoal', { projectId: inner }));
      const one = { ...task, key: `сверка ${tag}`, goalId: inner };
      const { kind, ...due } = one;
      const sync = (items: object[]) =>
        app.alone('projects', 'syncAppTasks', { kind, items });
      const [opened, closed] = [await sync([due]), await sync([])];
      check(
        `syncAppTasks: ${JSON.stringify([opened, closed].map(expectOk))}`,
        opened.ok && closed.ok,
      );
      expectOk(
        await app.alone('projects', 'completeProject', {
          ...{ projectId: inner, words: 'Сдан' },
        }),
      );
      const inside = expectOk(
        await app.alone('projects', 'listNestedGoals', { goalId: outer }),
      ) as unknown as { step: string }[];
      check(
        `listNestedGoals: ${inside.map(({ step }) => step)}`,
        inside.length === 1 && inside[0]?.step === 'done',
      );
      const all = { projectId: outer };
      expectOk(await app.alone('projects', 'completeProject', all));
      check('вложенная учёба: внешняя закрыта без слов', true);
    } finally {
      await service.down();
    }
  }

  console.log('откат: прежний сервис на данных нынешнего');
  const back = new writer.LiveService(dir, { people });
  try {
    const app = writer.consumer({ url: back.url, app: SCHOOL });
    const all = expectOk(await app.projects(flow));
    check(`listProjects: дел ${all.length}`, all.length > kits.size);
    for (const one of all) expectOk(await app.history(one.projectId));
    const stage = { projectId, name: 'После отката', result: 'Есть' };
    await back.act(ANNA, 'addStage', { ...stage, check: 'Да' }, 'projects');
    check('дела открываются и меняются', true);
  } finally {
    await back.down();
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exitCode = failed > 0 ? 1 : 0;
