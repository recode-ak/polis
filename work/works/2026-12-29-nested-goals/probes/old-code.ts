// Запускает old-code.sh: каталоги с кодом тега v0.18.0 и ступеньки.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectOk, TEST_NOW, testUuid } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { goalIdOf } from '../../../../backend/projects/src/move-stages';
import * as nowClient from '../../../../connect/src/consumer.fixture';
import * as nowService from '../../../../connect/src/live-service.fixture';
import { moveStages, takeBack } from '../../../../scripts/move-stages';

type Kit = typeof nowClient & typeof nowService;
const now: Kit = { ...nowClient, ...nowService };
const kitOf = async (from: string | undefined): Promise<Kit> => ({
  ...(await import(`${from}/connect/src/consumer.fixture.ts`)),
  ...(await import(`${from}/connect/src/live-service.fixture.ts`)),
});
const [tag, step] = [await kitOf(Bun.argv[2]), await kitOf(Bun.argv[3])];

const [ANNA, BORIS] = [testUuid(1), testUuid(2)];
const people = [
  person({ uuid: ANNA, name: 'Анна', telegramId: 1 }),
  person({ uuid: BORIS, name: 'Борис', telegramId: 2 }),
];
const basis = 'проба';
/** Скрипт откладывает прежнее рядом с данными, поэтому они — на уровень ниже. */
const root = mkdtempSync(join(tmpdir(), 'polis-move-stages-'));
const dir = join(root, 'data');
mkdirSync(dir);
let failed = 0;
const check = (what: string, isRight: boolean) => {
  console.log(`  ${isRight ? 'да ' : 'НЕТ'} ${what}`);
  if (!isRight) failed += 1;
};

/** Первая стадия возвращена и принята, вторая идёт и с работой, третья впереди. */
async function fill(): Promise<{ polisId: string; projectId: string }> {
  const service = new now.LiveService(dir, { people });
  try {
    const act = async <T>(uc: string, input: object, module = 'projects') =>
      (await service.act(ANNA, uc, input, module)) as T;
    const company = { name: 'Школа', leaderId: ANNA, basis };
    const { polisId } = await act<{ polisId: string }>(
      'registerPolis',
      company,
      'polis',
    );
    const member = { polisId, personId: BORIS, voice: false, basis };
    await act('acceptMember', member, 'polis');
    const { projectId } = await act<{ projectId: string }>('createProject', {
      ...{ polisId, name: 'Сайт', result: 'Есть', managerId: ANNA },
    });
    for (const name of ['Замысел', 'Макет', 'Код']) {
      await act('addStage', { projectId, name, result: 'Есть', check: 'Да' });
    }
    const first = { projectId, stage: 1 };
    await act('startStage', first);
    await act('submitStage', { ...first, ready: 'Готов', where: 'Там' });
    await act('returnStage', { ...first, words: 'Не то', basis: 'own' });
    await act('submitStage', { ...first, ready: 'Готов', where: 'Там' });
    await act('acceptStage', { ...first, words: 'Да', basis: 'own' });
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
    const text = [
      row(minute(1), { ...human, message: { content: 'сделай' } }),
      row(minute(11), { type: 'assistant', message: { content: edit } }),
      row(minute(60), { ...human, message: { content: 'спасибо' } }),
    ].join('');
    const part = {
      ...{ agent: 'claude-code', session: 's-1', file: 's-1.jsonl' },
      projects: [{ dir: '/w/site', project: 'Школа/Сайт' }],
    };
    const send = (sent: object) =>
      service.act(BORIS, 'acceptSessionPart', sent, 'artifacts');
    const { next } = (await send({ ...part, from: 0, text })) as {
      next: number;
    };
    service.setNow(minute(180));
    await send({ ...part, from: next, text: '' });
    await service.recordWork();
    return { polisId, projectId };
  } finally {
    await service.down();
  }
}

/** Что отвечает сервис `server` клиенту `client` на тех же данных. */
async function ask(client: Kit, server: Kit, polisId: string, id: string) {
  const service = new server.LiveService(dir, { people });
  try {
    const app = client.consumer({ url: service.url, app: 'shop' });
    return {
      list: expectOk(await app.projects(polisId)),
      project: expectOk(await app.project(id)),
      history: expectOk(await app.history(id)),
      work: expectOk(await app.projectWork(id)),
    };
  } finally {
    await service.down();
  }
}

try {
  const { polisId, projectId } = await fill();
  const before = await ask(tag, now, polisId, projectId);
  const { work } = before;
  console.log('до переноса, клиент v0.18.0');
  check('у работы есть стадия', JSON.stringify(work).includes('"Макет"'));
  const aside = (await moveStages(dir)).at(-1)?.split('--back ')[1] ?? '';

  const after = await ask(tag, now, polisId, projectId);
  console.log('после переноса, клиент v0.18.0, сервис нынешний');
  check('listProjects: проект один', after.list.length === 1);
  check('getProject: стадий нет', after.project.stages.length === 0);
  check('getProject: план 0', after.project.progress.total === 0);
  check(
    'getHistory: те же записи',
    Bun.deepEquals(after.history.records, before.history.records),
  );
  const said = JSON.stringify(after.work);
  check('getProjectWork: стадии у работы нет', !said.includes('"Макет"'));
  check(
    `getProjectWork: время то же, ${JSON.stringify(work.time)}`,
    Bun.deepEquals(after.work.time, work.time),
  );

  console.log('после переноса, ступенька целиком');
  const back = await ask(step, step, polisId, projectId);
  check('проект открывается', back.project.stages.length === 0);
  const inner = await ask(step, step, polisId, goalIdOf(projectId, 1));
  check('принятая вложенная выполнена', inner.project.state === 'completed');
  check('история вложенной читается', inner.history.records.length === 6);

  console.log('после --back, клиент v0.18.0');
  await takeBack(dir, { aside });
  const again = await ask(tag, now, polisId, projectId);
  check('ответы прежние', Bun.deepEquals(again, before));
} finally {
  rmSync(root, { recursive: true, force: true });
}
process.exitCode = failed > 0 ? 1 : 0;
