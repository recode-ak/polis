import { Database } from 'bun:sqlite';
import { beforeEach, describe, expect, it } from 'bun:test';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { EventFile } from '@polis/be-app';
import { checkRecords } from '@polis/be-history';
import { ProjectJsonRepo } from '@polis/be-projects';
import { ok, Trace, UserCaller } from 'dmg-core';
import {
  AwaitingBus,
  expectOk,
  MemoryLogger,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { goalIdOf, type Project } from '../backend/projects/src/move-stages';
import { App } from '../runners/assembly/src/app';
import { DataLock } from '../runners/assembly/src/data-lock';
import { moveStages, type Step, takeBack } from './move-stages';

// Разовый перенос стадий: удалить вместе со скриптом. Данные выдуманы и
// заведены самим приложением, каждое действие — своим днём.

type Row = {
  readonly uuid: string;
  readonly objectId: string;
  readonly event: string;
  readonly no: number;
  readonly at: number;
  readonly by?: string;
  readonly [field: string]: unknown;
};

const temp = useTempDir('move-stages-');
const [LEADER, MARAT, VERA, OLEG] = [
  testUuid('nurbolat'),
  testUuid('marat'),
  testUuid('vera'),
  testUuid('oleg'),
];
const people = [LEADER, MARAT, VERA, OLEG].map((uuid, at) =>
  person({ uuid, name: `Человек ${at}`, telegramId: 1001 + at }),
);
const DAY = 86_400_000;
const T0 = Date.UTC(2027, 0, 11);
const reason = 'так решили';
const basis = reason;

let root: string;
let data: string;
let day: number;
let company: string;

const act = async <T = { projectId: string }>(
  path: string,
  input: object,
  by = MARAT,
): Promise<T> => {
  day += 1;
  const at = T0 + day * DAY;
  const [module = '', uc = ''] = path.split('.');
  const app = new App(
    { mode: 'test', dataDir: data, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => at },
  );
  const trace = Trace.fromRequest({
    requestId: crypto.randomUUID(),
    channel: { name: 'cli' },
  });
  const caller = new UserCaller({ uuid: by });
  return expectOk(
    await app.dispatchByName(module, { uc, input }, caller, trace),
  ) as T;
};

const readJson = <T>(dir: string, name: string) =>
  JSON.parse(readFileSync(join(dir, name), 'utf8')) as T;
const projects = (dir = data) =>
  readJson<Project[]>(dir, 'projects.project.json');
const events = (dir = data) => readJson<Row[]>(dir, 'events.json');
const one = (uuid: string) => {
  const found = projects().find((row) => row.uuid === uuid);
  if (!found) throw new Error(`нет ${uuid}`);
  return found;
};
/** Всё, что скрипт может поменять, — байтами. */
const bytes = () =>
  ['projects.project.json', 'events.json'].map((name) =>
    readFileSync(join(data, name), 'utf8'),
  );
const asides = () =>
  readdirSync(root).filter((name) => name.startsWith('data.stages-'));
/** Отложенное законченными переносами, последнее — в конце. */
const finished = () =>
  asides()
    .filter((name) => /-\d+T\d+Z$/.test(name) && !name.includes('undone'))
    .sort();
/** Отменяет последний законченный перенос. */
const undoLast = (options: object = {}) =>
  takeBack(data, { aside: finished().at(-1) ?? 'нет', ...options });

const createProject = async (name: string, extra: object = {}) => {
  const made = { polisId: company, name, result: 'Есть', managerId: VERA };
  return (await act('projects.createProject', { ...made, ...extra })).projectId;
};
const addStage = (projectId: string, name: string, extra: object = {}) =>
  act('projects.addStage', {
    ...{ projectId, name, result: `Готово: ${name}`, check: 'Открыть' },
    ...extra,
  });
const start = (projectId: string, stage: number, by = VERA) =>
  act('projects.startStage', { projectId, stage }, by);
const submit = (projectId: string, stage: number, ready = 'Сделано') =>
  act('projects.submitStage', { projectId, stage, ready, where: 'Сайт' }, VERA);
const giveBack = (projectId: string, stage: number, extra: object = {}) =>
  act('projects.returnStage', {
    ...{ projectId, stage, words: 'Доделать', basis: 'own', ...extra },
  });
const accept = (projectId: string, stage: number, extra: object = {}) =>
  act('projects.acceptStage', {
    ...{ projectId, stage, words: 'Годится', basis: 'own', ...extra },
  });

beforeEach(async () => {
  root = temp().path;
  data = join(root, 'data');
  mkdirSync(data);
  day = 0;
  const made = { name: 'u7-dev', leaderId: LEADER, organizerIds: [MARAT] };
  ({ polisId: company } = await act<{ polisId: string }>(
    'polis.registerPolis',
    { ...made, basis },
    LEADER,
  ));
  for (const personId of [VERA, OLEG]) {
    const accepted = { polisId: company, personId, voice: false, basis };
    await act('polis.acceptMember', accepted);
  }
});

/**
 * Стадии: 1 — принята, слова сдачи и приёмки исправлены; 2 — дважды возвращена
 * и принята со слов прежнего заказчика; 3 — возвращена; 4 — сдана; 5 — впереди,
 * переименована, срок перенесён, встала перед третьей; 6 — впереди, как есть.
 */
async function rich(name = 'Сайт') {
  const site = await createProject(name, { customer: 'Клиника' });
  for (const stage of ['Замысел', 'Макет', 'Код', 'Тест']) {
    await addStage(site, stage);
  }
  await start(site, 1);
  await submit(site, 1);
  const sent = (await lastNo(site)) as number;
  const fix = { projectId: site, field: 'ready', text: 'Сделано всё' };
  await act('projects.correctWords', { ...fix, record: sent }, VERA);
  await accept(site, 1);
  const accepted = await lastNo(site);
  const praise = { projectId: site, field: 'words', text: 'Очень годится' };
  await act('projects.correctWords', { ...praise, record: accepted });

  await act('projects.changeProject', { projectId: site, name: `${name}-2` });
  await start(site, 2);
  await submit(site, 2, 'Первая сдача');
  await giveBack(site, 2);
  await submit(site, 2, 'Вторая сдача');
  await giveBack(site, 2, { basis: 'customer', saidBy: 'Айгуль' });
  await submit(site, 2, 'Третья сдача');
  await accept(site, 2, { basis: 'customer', saidBy: 'Айгуль' });
  await act('projects.changeProject', { projectId: site, customer: 'Школа' });

  await start(site, 3);
  await submit(site, 3);
  await giveBack(site, 3);
  await start(site, 4);
  await submit(site, 4);
  await addStage(site, 'Показ', { due: '2027-05-01', before: 3 });
  const moved = { projectId: site, stage: 5, due: '2027-06-01', reason };
  await act('projects.moveStageDue', moved);
  const renamed = { name: 'Показ людям', result: 'Показано', reason };
  await act('projects.changeStage', { projectId: site, stage: 5, ...renamed });
  await addStage(site, 'Итог');
  return site;
}
const lastNo = async (projectId: string) => one(projectId).lastRecord;

describe('перенос', () => {
  it('состояние вложенных — то же, что у стадий; у проекта план пуст, остальное прежнее', async () => {
    const site = await rich();
    const plain = await createProject('Без стадий');
    const [was, wasPlain] = [one(site), one(plain)];

    await moveStages(data);

    const { stages, stageDueMoves, addedAfterStart, ...rest } = one(site);
    expect({ stages, stageDueMoves, addedAfterStart }).toEqual({
      ...{ stages: [], stageDueMoves: 0, addedAfterStart: 0 },
    });
    expect(was).toMatchObject(rest);
    expect(one(plain)).toEqual(wasPlain);

    const goal = (stage: number) => one(goalIdOf(site, stage));
    const orders = [1, 2, 5, 3, 4, 6].map((no) => goal(no).nested?.order);
    expect(orders).toEqual([1, 2, 3, 4, 5, 6]);
    const [first, second, third, fourth, fifth, sixth] = was.stages
      .toSorted((a, b) => a.stage - b.stage)
      .map((stage) => ({ stage, goal: goal(stage.stage) }));
    expect(first?.goal).toMatchObject({
      ...{ name: 'Замысел', result: 'Готово: Замысел', state: 'completed' },
      ...{ polisId: company, managerId: VERA },
      closed: {
        ...{ by: MARAT, at: first?.stage.acceptance?.at },
        words: { text: 'Очень годится', previous: [{ text: 'Годится' }] },
      },
      nested: {
        ...{ goalId: site, check: 'Открыть', acceptance: { basis: 'own' } },
        submission: { ready: { text: 'Сделано всё' } },
      },
    });
    expect(second?.goal.nested).toMatchObject({
      returned: { times: 2, customer: 'Клиника', saidBy: 'Айгуль' },
      acceptance: { basis: 'customer', customer: 'Клиника', saidBy: 'Айгуль' },
    });
    expect(third?.goal.nested).toMatchObject({
      ...{ step: 'started', returned: { times: 1 } },
      submission: { ready: { text: 'Сделано' } },
    });
    expect(fourth?.goal).toMatchObject({
      ...{ state: 'open', nested: { step: 'submitted' } },
    });
    expect(fifth?.goal).toMatchObject({
      ...{ name: 'Показ людям', formerNames: ['Показ'], dueMoves: 1 },
      ...{ due: '2027-06-01', firstDue: '2027-05-01' },
      nested: { step: 'next' },
    });
    expect(sixth?.goal.nested).toMatchObject({ step: 'next' });
  });

  it('история: прежние строки те же, у вложенной — записи её стадии с теми же днём и автором', async () => {
    const site = await rich();
    // Строку правили руками: поля в ней не в том порядке, что у сервиса.
    const [head, ...tail] = events();
    const turned = Object.fromEntries(Object.entries(head ?? {}).reverse());
    const text = JSON.stringify([turned, ...tail], undefined, 2);
    writeFileSync(join(data, 'events.json'), text);
    const was = events();

    await moveStages(data);

    expect(bytes()[1]?.startsWith(text.slice(0, -2))).toBe(true);
    const now = events();
    expect(now.slice(0, was.length)).toEqual(was);
    const second = now.filter((row) => row.objectId === goalIdOf(site, 2));
    expect(second.map(({ event }) => event.split('.').at(-1))).toEqual([
      ...['created', 'goalStarted'],
      ...['goalSubmitted', 'goalReturned', 'goalSubmitted', 'goalReturned'],
      ...['goalSubmitted', 'completed'],
    ]);
    expect(second.map(({ no }) => no)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const about = was.filter((row) => row.objectId === site && row.stage === 2);
    expect(second.map(({ at, by }) => ({ at, by }))).toEqual(
      about.map(({ at, by }) => ({ at, by })),
    );
    const [created] = second;
    expect(created).toMatchObject({
      goal: { projectId: site, name: 'Сайт' },
      ...{ check: 'Открыть', managerId: VERA },
    });
    // Исправление попало к своей стадии, номер — уже у вложенной.
    const first = now.filter((row) => row.objectId === goalIdOf(site, 1));
    expect(first.map(({ no, record }) => [no, record])).toEqual([
      ...[
        [1, undefined],
        [2, undefined],
        [3, undefined],
        [4, 3],
        [5, undefined],
        [6, 5],
      ],
    ]);
    // Встала перед соседней — та названа именем того дня.
    const fifth = now.find((row) => row.objectId === goalIdOf(site, 5));
    expect(fifth).toMatchObject({
      before: { projectId: goalIdOf(site, 3), name: 'Код' },
      goal: { projectId: site, name: 'Сайт-2' },
    });
  });

  it('читается сервисом: дела, записи, действия с вложенной', async () => {
    const site = await rich();
    await moveStages(data);

    const all = await new ProjectJsonRepo(
      join(data, 'projects.project.json'),
    ).findAll();
    const ids = all.map(({ uuid }) => uuid);
    await checkRecords(new EventFile(join(data, 'events.json')), ids);
    const goal = { projectId: goalIdOf(site, 4), words: 'Да', basis: 'own' };
    // Принимает руководитель проекта, а не любой организатор.
    await act('projects.acceptGoal', goal, VERA);
    expect(one(goalIdOf(site, 4)).state).toBe('completed');
    await act('projects.startGoal', { projectId: goalIdOf(site, 6) }, VERA);
  });

  it('исправленные исправления и правка руководителя проекта; принял названный', async () => {
    const site = await createProject('Сайт');
    await addStage(site, 'Замысел');
    const named = { projectId: site, acceptorId: LEADER, reason };
    await act('projects.assignAcceptor', named);
    await start(site, 1);
    await submit(site, 1);
    const record = await lastNo(site);
    for (const text of ['Раз', 'Два']) {
      const fix = { projectId: site, record, field: 'where', text };
      await act('projects.correctWords', fix, VERA);
    }
    const words = { projectId: site, stage: 1, words: 'Да', basis: 'own' };
    await act('projects.acceptStage', words, LEADER);
    const led = { projectId: site, managerId: OLEG, reason };
    await act('projects.assignManager', led);

    const said = await moveStages(data);

    expect(one(goalIdOf(site, 1))).toMatchObject({
      managerId: OLEG,
      nested: {
        acceptance: { basis: 'own', byAcceptor: true },
        submission: {
          where: { text: 'Два', previous: [{ text: 'Сайт' }, { text: 'Раз' }] },
        },
      },
    });
    expect(said.join('\n')).toContain('руководителя меняли');
  });

  it('id и записи на второй копии те же', async () => {
    await rich();
    cpSync(data, join(root, 'copy'), { recursive: true });
    await moveStages(data);
    await moveStages(join(root, 'copy'));

    expect(projects(join(root, 'copy'))).toEqual(projects());
    expect(events(join(root, 'copy'))).toEqual(events());
  });

  it('стадий нет — переносить нечего, ничего не записано', async () => {
    await createProject('Сайт');
    const was = bytes();
    expect((await moveStages(data)).join()).toContain('переносить нечего');
    expect(bytes()).toEqual(was);
    expect(asides()).toEqual([]);
  });
});

it('правка «как проверить» повторена', async () => {
  const site = await createProject('Сайт');
  await addStage(site, 'Замысел');
  const said = { projectId: site, stage: 1, name: 'Идея', check: 'Нажать' };
  await act('projects.changeStage', said);
  await moveStages(data);
  expect(one(goalIdOf(site, 1)).nested?.check).toBe('Нажать');
});

describe('--dry и список проектов', () => {
  it('печатает таблицу и кто принимает — без имён людей; не пишет', async () => {
    const site = await rich();
    const was = bytes();

    const said = (await moveStages(data, { dry: true })).join('\n');

    expect(bytes()).toEqual(was);
    expect(asides()).toEqual([]);
    for (const stage of [1, 2, 3, 4, 5, 6]) {
      expect(said).toContain(goalIdOf(site, stage));
    }
    expect(said).toContain(LEADER);
    expect(said).toContain(MARAT);
    expect(said).toContain(`руководитель ${VERA}`);
    expect(said).not.toContain('Человек');
    expect(said).toContain('сдано — 1');
  });

  it('руководитель вышел из полиса — принимать некому, сказано', async () => {
    const site = await createProject('Сайт');
    await addStage(site, 'Замысел');
    // Приложение такого не даст, а руками или прежней версией — бывает.
    const rows = readJson<{ members: { personId: string }[] }[]>(
      data,
      'polis.polis.json',
    );
    for (const row of rows) {
      row.members = row.members.filter(({ personId }) => personId !== VERA);
    }
    writeFileSync(join(data, 'polis.polis.json'), JSON.stringify(rows));
    const said = (await moveStages(data, { dry: true })).join('\n');
    expect(said).toContain('принимать некому');
  });

  it('названные проекты — раньше, остальные — вторым заходом', async () => {
    const [one1, two] = [await rich('Сайт'), await rich('Бот')];
    const other = one(two);

    await moveStages(data, { projectIds: [one1] });
    expect(one(two)).toEqual(other);
    expect(one(one1).stages).toEqual([]);

    await moveStages(data);
    expect(one(two).stages).toEqual([]);
    expect(projects().filter(({ nested }) => nested)).toHaveLength(12);
    expect(asides()).toHaveLength(2);
  });

  it('незнакомый id и проект без стадий — отказ', async () => {
    const plain = await createProject('Сайт');
    for (const id of [plain, testUuid('нет такого')]) {
      await expect(moveStages(data, { projectIds: [id] })).rejects.toThrow(id);
    }
  });
});

describe('чего не умеет — отказ до первой записи', () => {
  const refuses = async (about: RegExp) => {
    const was = bytes();
    await expect(moveStages(data)).rejects.toThrow(about);
    expect(bytes()).toEqual(was);
    expect(asides()).toEqual([]);
  };
  /** Правка данных в обход приложения. */
  const edit = (name: string, change: (rows: Row[]) => void) => {
    const rows = readJson<Row[]>(data, name);
    change(rows);
    writeFileSync(join(data, name), JSON.stringify(rows, undefined, 2));
  };

  it('убранная и разделённая', async () => {
    const site = await createProject('Сайт');
    await addStage(site, 'Замысел');
    await addStage(site, 'Макет');
    await act('projects.removeStage', { projectId: site, stage: 2, reason });
    await refuses(/убранные или разделённые/);
  });

  it('свой полис', async () => {
    const site = await createProject('Сайт');
    await addStage(site, 'Замысел');
    const team = { kind: 'project', name: 'Команда', basis, leaderId: VERA };
    const { polisId } = await act<{ polisId: string }>('polis.foundPolis', {
      ...{ parentId: company, ...team, organizerIds: [MARAT] },
    });
    const given = { projectId: site, ownPolisId: polisId, reason };
    await act('projects.giveOwnPolis', given);
    await refuses(/свой полис/);
  });

  it('закрытый со стадиями', async () => {
    const site = await createProject('Сайт');
    await addStage(site, 'Замысел');
    await act('projects.stopProject', { projectId: site, reason });
    await refuses(/закрыт/);
  });

  it('незнакомая запись о стадии', async () => {
    const site = await createProject('Сайт');
    await addStage(site, 'Замысел');
    edit('events.json', (rows) => {
      const last = rows.at(-1);
      if (last) {
        rows.push({
          ...{ ...last, uuid: crypto.randomUUID(), no: last.no + 1 },
          event: 'projects.project.stagePainted',
        });
      }
    });
    await refuses(/stagePainted/);
  });

  it('состояние разошлось с записями: пропала запись о начале', async () => {
    const site = await createProject('Сайт');
    await addStage(site, 'Замысел');
    await start(site, 1);
    edit('events.json', (rows) => void rows.pop());
    await refuses(/стадия 1/);
  });

  it('вложенная с таким id или такая запись уже есть', async () => {
    const site = await createProject('Сайт');
    await addStage(site, 'Замысел');
    const other = await createProject('Другой');
    edit('projects.project.json', (rows) => {
      const at = rows.findIndex(({ uuid }) => uuid === other);
      rows[at] = { ...(rows[at] as Row), uuid: goalIdOf(site, 1) };
    });
    await refuses(/уже есть/);
  });

  it('вложенные у проекта уже есть', async () => {
    const site = await createProject('Сайт');
    await addStage(site, 'Замысел');
    const other = await createProject('Другой');
    await addStage(other, 'Макет');
    await moveStages(data, { projectIds: [other] });
    const first = asides();
    edit('projects.project.json', (rows) => {
      const at = rows.findIndex(({ uuid }) => uuid === goalIdOf(other, 1));
      const inner = rows[at] as Row;
      const nested = { ...(inner.nested as object), goalId: site };
      rows[at] = { ...inner, nested };
    });
    const was = bytes();
    await expect(moveStages(data)).rejects.toThrow(/вложенные .* уже есть/);
    expect(bytes()).toEqual(was);
    expect(asides()).toEqual(first);
  });

  it('стадию завёл не человек; у записи поле, которое не повторить', async () => {
    const site = await createProject('Сайт');
    await addStage(site, 'Замысел');
    const text = readFileSync(join(data, 'events.json'), 'utf8');
    edit('events.json', (rows) => {
      const { by: _, ...last } = rows.pop() as Row;
      rows.push(last);
    });
    await refuses(/не человек/);
    writeFileSync(join(data, 'events.json'), text);
    edit('events.json', (rows) => {
      rows.push({ ...(rows.pop() as Row), colour: 'красный' });
    });
    await refuses(/colour не повторилось/);
  });

  it('сервис на этих данных работает — отказ; --dry и копии он не мешает', async () => {
    await rich();
    cpSync(data, join(root, 'copy'), { recursive: true });
    const service = Bun.spawn(
      [
        ...['bun', '-e', 'console.log(1); await Bun.sleep(60_000)'],
        'runners/service/src/main.ts',
      ],
      {
        ...{ cwd: root, env: { ...process.env, APP_DATA_DIR: 'data' } },
        ...{ stdin: 'ignore', stdout: 'pipe' },
      },
    );
    try {
      await service.stdout.getReader().read();
      await refuses(new RegExp(`сервис работает.*${service.pid}`));
      await moveStages(data, { dry: true });
      await moveStages(join(root, 'copy'));
    } finally {
      service.kill();
      await service.exited;
    }
    await moveStages(data);
  });

  it('данные держит другой', async () => {
    await rich();
    const held = Promise.withResolvers<void>();
    const free = Promise.withResolvers<void>();
    const other = new DataLock(data).run(async () => {
      held.resolve();
      await free.promise;
      return ok();
    });
    await held.promise;
    await expect(moveStages(data, { patience: 30 })).rejects.toThrow(/заняты/);
    free.resolve();
    expectOk(await other);
  });
});

/** Обрыв: скрипт убит сразу после шага. */
const killedAfter = async (step: Step) => {
  const onStep = (done: Step) => {
    if (done === step) throw new Error('убит');
  };
  await expect(moveStages(data, { onStep })).rejects.toThrow('убит');
};

describe('обрыв, повтор и возврат', () => {
  it('до отложенных: данные прежние, повтор переносит', async () => {
    const site = await rich();
    const was = bytes();
    await killedAfter('drafted');
    expect(bytes()).toEqual(was);
    await moveStages(data);
    expect(one(site).stages).toEqual([]);
  });

  for (const step of ['aside', 'events', 'projects'] as const) {
    it(`после «${step}»: повтор без возврата — отказ; возврат даёт прежнее; повтор — тот же итог`, async () => {
      const site = await rich();
      cpSync(data, join(root, 'copy'), { recursive: true });
      await moveStages(join(root, 'copy'));
      const was = bytes();

      await killedAfter(step);
      const broken = bytes();
      // Прежние отложены целиком раньше первой подмены, события — раньше дел.
      const names = ['projects.project.json', 'events.json'];
      const aside = names.map((name) =>
        readFileSync(join(root, 'data.stages-started', name), 'utf8'),
      );
      expect(aside).toEqual(was);
      expect(broken.map((text, at) => text !== was[at])).toEqual([
        ...[step === 'projects', step !== 'aside'],
      ]);
      await expect(moveStages(data)).rejects.toThrow(/уже начинали.*--back/s);
      expect(bytes()).toEqual(broken);

      await takeBack(data);
      expect(bytes()).toEqual(was);

      await moveStages(data);
      expect(one(site).stages).toEqual([]);
      expect(projects()).toEqual(projects(join(root, 'copy')));
      expect(events()).toEqual(events(join(root, 'copy')));
    });
  }

  it('записалось не то — сказано вернуть, и возврат возвращает', async () => {
    await rich();
    const was = bytes();
    const onStep = (step: Step) => {
      if (step !== 'projects') return;
      const rows = JSON.stringify(events().slice(0, -1));
      writeFileSync(join(data, 'events.json'), rows);
    };
    await expect(moveStages(data, { onStep })).rejects.toThrow(/--back/);
    await takeBack(data);
    expect(bytes()).toEqual(was);
  });

  for (const step of ['events', 'projects', 'snapshots'] as const) {
    it(`возврат оборван после «${step}» — повтор доводит до конца`, async () => {
      await rich();
      const was = bytes();
      await moveStages(data);
      const moved = bytes();
      const snapshot = join(root, 'db-backups', '2027-01-02', 'data');
      cpSync(data, snapshot, { recursive: true });
      const onStep = (done: Step) => {
        if (done === step) throw new Error('убит');
      };
      await expect(undoLast({ onStep })).rejects.toThrow('убит');
      // Дела — последними: по ним повтор находит, что ещё убрать.
      expect(bytes()[1]).toBe(was[1] as string);
      expect(bytes()[0]).toBe((step === 'events' ? moved : was)[0] as string);
      await undoLast();
      expect(bytes()).toEqual(was);
      expect(readdirSync(join(root, 'db-backups'))).toEqual([]);
    });
  }

  it('после удачного переноса возврат — байт в байт; второй раз возвращать нечего', async () => {
    await rich();
    const was = bytes();
    await moveStages(data);
    const moved = bytes();
    await undoLast();
    expect(bytes()).toEqual(was);
    // Ничего не удалено: перенесённое лежит рядом.
    const undone = asides().find((name) => name.includes('undone')) ?? '';
    expect(readFileSync(join(root, undone, 'events.json'), 'utf8')).toBe(
      moved[1] as string,
    );
    await expect(takeBack(data)).rejects.toThrow(/возвращать нечего/);
  });

  it('два захода: второй оборван до отложенных — возврат первого не трогает', async () => {
    const [own, other] = [await rich('Бот'), await rich('Сайт')];
    await moveStages(data, { projectIds: [own] });
    const [first] = finished();
    const was = bytes();
    await killedAfter('drafted');

    const refusal = takeBack(data);
    await expect(refusal).rejects.toThrow(first as string);
    await expect(refusal).rejects.toThrow(own);
    expect(bytes()).toEqual(was);

    await moveStages(data);
    expect(one(other).stages).toEqual([]);
    expect(finished()).toHaveLength(2);
  });

  it('два захода: возврат второго повторён — первый цел', async () => {
    const [own, other] = [await rich('Бот'), await rich('Сайт')];
    await moveStages(data, { projectIds: [own] });
    const was = bytes();
    for (const step of ['aside', 'events', 'projects'] as const) {
      await killedAfter(step);
      await takeBack(data);
      expect(bytes()).toEqual(was);
      await expect(takeBack(data)).rejects.toThrow(/незаконченного .* нет/);
      expect(bytes()).toEqual(was);
    }
    await moveStages(data);
    const aside = finished().at(-1) as string;
    await takeBack(data, { aside });
    await expect(takeBack(data, { aside })).rejects.toThrow(/такого .* нет/);
    expect(bytes()).toEqual(was);
    expect(one(own).stages).toEqual([]);
    expect(one(other).stages).toHaveLength(6);
  });

  it('первый заход отменяют при втором: второй цел; при незаконченном — отказ', async () => {
    const [own, other] = [await rich('Бот'), await rich('Сайт')];
    const plan = one(own);
    await moveStages(data, { projectIds: [own] });
    const aside = finished()[0] as string;
    await killedAfter('events');
    await expect(takeBack(data, { aside })).rejects.toThrow(/не кончен/);
    await takeBack(data);
    await moveStages(data);
    const kept = one(goalIdOf(other, 1));

    await takeBack(data, { aside: join(root, aside) });

    expect(one(own)).toEqual(plan);
    expect(one(other).stages).toEqual([]);
    expect(one(goalIdOf(other, 1))).toEqual(kept);
  });

  it('проекта, который не переносили, возврат не касается', async () => {
    const site = await rich('Сайт');
    const other = await createProject('Другой');
    await addStage(other, 'Замысел');
    await moveStages(data, { projectIds: [site] });
    await act('projects.removeStage', { projectId: other, stage: 1, reason });
    const was = one(other);

    const said = (await undoLast()).join('\n');

    expect(one(other)).toEqual(was);
    expect(said).toContain('Вложенных уйдёт — 6,');
  });

  it('записанное после переноса: чужое цело, пропадает только внутри вложенных', async () => {
    const site = await rich();
    await moveStages(data);
    const inner = goalIdOf(site, 6);
    await act('projects.startGoal', { projectId: inner }, VERA);
    const deep = { goalId: inner, name: 'Часть', result: 'Есть' };
    const { projectId: part } = await act('projects.addGoal', deep, VERA);
    await act('projects.changeProject', { projectId: site, name: 'Портал' });
    const task = { polisId: company, text: 'Позвонить', assigneeId: OLEG };
    const { taskId } = await act<{ taskId: string }>(
      'projects.createTask',
      task,
    );
    const inTask = { ...task, goalId: inner };
    const { taskId: orphan } = await act<{ taskId: string }>(
      'projects.createTask',
      inTask,
    );
    const later = await createProject('Новый');

    const seen = (await undoLast({ dry: true })).join('\n');
    expect(seen).toContain('goalStarted');
    expect(seen).toContain(part);
    expect(seen).toContain(`задача без цели: ${orphan}`);
    expect(seen).not.toContain(taskId);
    expect(one(site).stages).toEqual([]);

    await undoLast();

    expect(one(site)).toMatchObject({ name: 'Портал' });
    expect(one(site).stages).toHaveLength(6);
    expect(projects().some(({ nested }) => nested)).toBe(false);
    const ids = [...projects().map(({ uuid }) => uuid), taskId, orphan];
    expect(ids).toContain(later);
    await checkRecords(new EventFile(join(data, 'events.json')), ids);
    await start(site, 6);
  });

  it('--back --dry: труд и отчёты на вложенных, закрытый после переноса', async () => {
    const site = await rich();
    await moveStages(data);
    const inner = goalIdOf(site, 6);
    await act('projects.stopProject', { projectId: site, reason });
    const rows = (name: string, table: string, column: string) => {
      const db = new Database(join(data, name));
      db.run(`CREATE TABLE IF NOT EXISTS ${table} (uuid TEXT, ${column} TEXT)`);
      const put = db.query(
        `INSERT INTO ${table} (uuid, ${column}) VALUES (?, ?)`,
      );
      for (const [at, id] of [inner, inner, site].entries())
        put.run(`${at}`, id);
      db.close();
    };
    rows('labor.db', 'work', 'project');
    rows('reports.db', 'report', 'goal');

    const said = (await undoLast({ dry: true })).join('\n');

    expect(said).toContain(`${inner}: записей работы — 2, отчётов — 2`);
    expect(said).not.toContain(`${site}: записей`);
    expect(said).toContain(
      `закрыт после переноса и останется закрытым: ${site}`,
    );
  });

  it('снимки, снятые после переноса, отодвинуты; прежние на месте', async () => {
    await rich();
    const snapshot = (name: string) =>
      cpSync(data, join(root, 'db-backups', name, 'data'), { recursive: true });
    snapshot('2027-01-01');
    await moveStages(data);
    snapshot('2027-01-02');
    snapshot('2027-01-03');

    // Снят между двумя подменами: вложенные только в делах.
    snapshot('2027-01-04');
    writeFileSync(
      join(root, 'db-backups', '2027-01-04', 'data', 'events.json'),
      readFileSync(join(root, 'db-backups', '2027-01-01', 'data/events.json')),
    );

    await undoLast();

    expect(readdirSync(join(root, 'db-backups'))).toEqual(['2027-01-01']);
    const away = readdirSync(root).filter((name) =>
      name.startsWith('db-backups.'),
    );
    expect(away).toHaveLength(1);
    expect(readdirSync(join(root, away[0] as string)).sort()).toEqual([
      ...['2027-01-02', '2027-01-03', '2027-01-04'],
    ]);
  });
});

describe('команда', () => {
  const run = async (...args: string[]) => {
    const child = Bun.spawn(
      ['bun', join(import.meta.dir, 'move-stages.ts'), ...args],
      { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
    );
    const [out, err] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    return { code: await child.exited, out, err };
  };

  it('--dry, перенос, --back; ошибка — код 1', async () => {
    const site = await rich();
    const was = bytes();
    expect(await run(data, '--dry')).toMatchObject({ code: 0, err: '' });
    expect(bytes()).toEqual(was);
    expect(await run(data, '--project', site)).toMatchObject({ code: 0 });
    expect(one(site).stages).toEqual([]);
    const unnamed = await run(data, '--back');
    expect(unnamed.code).toBe(1);
    const aside = finished()[0] as string;
    expect(unnamed.err).toContain(aside);
    const seen = await run(data, '--back', aside, '--dry');
    expect(seen).toMatchObject({ code: 0, err: '' });
    expect(one(site).stages).toEqual([]);
    expect(await run(data, '--back', aside)).toMatchObject({ code: 0 });
    expect(bytes()).toEqual(was);
    const nothing = await run(data, '--back');
    expect(nothing.code).toBe(1);
    expect(nothing.err).toContain('❌');
    expect((await run(data, '--drу')).code).toBe(1);
    const missing = join(dirname(data), `${basename(data)}-нет`);
    expect((await run(missing)).code).toBe(1);
    expect(existsSync(missing)).toBe(false);
  });
});
