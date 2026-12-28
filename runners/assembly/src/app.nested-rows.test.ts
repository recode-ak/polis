import { beforeEach, describe, expect, it } from 'bun:test';
import { EventFile } from '@polis/be-app';
import { checkRecords } from '@polis/be-history';
import {
  type Caller,
  GuestCaller,
  type Identified,
  UserCaller,
} from 'dmg-core';
import {
  AwaitingBus,
  expectOk,
  MemoryLogger,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from './app';

// Вложенные цели готовыми строками файлов: сервис читает их и тогда, когда
// операций, которые их записали, у него нет, — на такой сборке пережидают
// починку. Строки не менять: такими их запишет выпущенный код.

const dir = useTempDir('app-nested-rows-');
const T0 = Date.UTC(2027, 0, 10);
const APP = 'open-school';
const [LEADER, VERA] = [testUuid('nurbolat'), testUuid('vera')];
const people = [
  person({ uuid: LEADER, name: 'Нурболат', telegramId: 1001 }),
  person({ uuid: VERA, name: 'Вера', telegramId: 1002 }),
];
const leader = new UserCaller({ uuid: LEADER });
const byLeader = { personId: LEADER, name: 'Нурболат' };
const byVera = { personId: VERA, name: 'Вера' };

const run = async (
  path: string,
  input: object,
  caller: Caller<Identified> = new GuestCaller(),
) => {
  const [module = '', uc = ''] = path.split('.');
  const res = await new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger() },
  ).dispatchByName(module, { uc, input }, caller, testTrace());
  return JSON.parse(JSON.stringify(expectOk(res)));
};
const file = (name: string) => Bun.file(dir().file(name));

const OUTER = testUuid('outer');
const past = { day: '2026-05-04', imported: true };
const words = (text: string) => ({ text, at: T0 });
const plain = { goalId: OUTER, step: 'next' };
const started = { by: VERA, at: T0 };
const sent = {
  ...{ record: 3, by: VERA, at: T0 },
  ...{ ready: words('Макет'), where: words('figma') },
};
const decided = { basis: 'customer', customer: 'Клиника', saidBy: 'Анна' };
const returned = {
  ...{ record: 4, by: LEADER, at: T0, times: 1, words: words('Нет цен') },
  ...decided,
};

type Said = readonly [event: string, fields: object];
const goal = { projectId: OUTER, name: 'Сайт' };
const made = (name: string, more: object = {}): Said => [
  'created',
  { name, result: 'Есть', managerId: VERA, goal, ...more },
];
/** Имя, что сверх заведённой, и записи после первой. */
const NESTED: readonly {
  readonly name: string;
  readonly state?: object;
  readonly records: readonly Said[];
}[] = [
  {
    name: 'Возвращена',
    state: {
      nested: {
        ...{ ...plain, order: 1.5, step: 'started' },
        ...{ started, submission: sent, returned },
      },
    },
    records: [
      made('Возвращена', { check: 'Глазами', before: goal }),
      ['goalStarted', {}],
      ['goalSubmitted', { ready: 'Макет', where: 'figma' }],
      ['goalReturned', { words: 'Нет цен', customer: 'Клиника' }],
      ['changed', { check: 'Глазами', was: { check: null } }],
      ['changed', { check: null, was: { check: 'Глазами' } }],
    ],
  },
  {
    name: 'Принята',
    state: {
      nested: {
        ...{ ...plain, order: 2, step: 'submitted', started },
        ...{ submission: sent, acceptance: decided },
      },
      state: 'completed',
      closed: { record: 4, by: LEADER, at: T0, words: words('Да') },
    },
    records: [
      made('Принята'),
      ['goalStarted', {}],
      ['goalSubmitted', { ready: 'Макет', where: 'figma' }],
      ['completed', { words: 'Да', acceptance: decided }],
    ],
  },
  {
    name: 'Сделана',
    state: {
      nested: { ...plain, order: 3 },
      ...{ state: 'completed', happened: past },
      closed: { record: 2, app: APP, at: T0, happened: past },
    },
    records: [
      made('Сделана', { happened: past }),
      ['completed', { happened: past }],
    ],
  },
  {
    name: 'Остановлена',
    state: {
      nested: { ...plain, order: 4, step: 'submitted', submission: sent },
      state: 'stopped',
      closed: { record: 4, by: LEADER, at: T0, reason: words('Не нужна') },
    },
    records: [
      made('Остановлена'),
      ['goalStarted', {}],
      ['goalSubmitted', { ready: 'Макет', where: 'figma' }],
      ['stopped', { reason: 'Не нужна' }],
    ],
  },
  {
    // Остановили внешнюю: запись вложенной называет, вместе с какой.
    name: 'Остановлена с внешней',
    state: {
      nested: { ...plain, order: 5 },
      state: 'stopped',
      closed: { record: 2, by: LEADER, at: T0, reason: words('Не нужна') },
    },
    records: [
      made('Остановлена с внешней'),
      ['stopped', { reason: 'Не нужна', stoppedWith: OUTER }],
    ],
  },
];
const idOf = (name: string) => testUuid(`goal-${name}`);
const [RETURNED, DONE] = [idOf('Возвращена'), idOf('Сделана')];

const row = (polisId: string, uuid: string, name: string, no: number) => ({
  ...{ uuid, polisId, name, result: 'Есть', managerId: VERA },
  ...{ createdAt: T0, updatedAt: T0, version: 1, lastRecord: no },
  ...{ formerNames: [], dueMoves: 0, stages: [], dropped: [] },
  ...{ stageDueMoves: 0, addedAfterStart: 0, state: 'open' },
});
const eventsOf = (objectId: string, records: readonly Said[], app?: string) =>
  records.map(([kind, said], at) => ({
    ...{ uuid: crypto.randomUUID(), objectId, no: at + 1, at: T0 },
    ...{ event: `projects.project.${kind}`, ...said },
    ...(app ? { app } : { by: LEADER }),
  }));

let polisId: string;
beforeEach(async () => {
  const about = { name: 'Студия', leaderId: LEADER, basis: 'делаем' };
  ({ polisId } = await run('polis.registerPolis', about, leader));
  const top = { ...row(polisId, OUTER, 'Сайт', 1), customer: 'Клиника' };
  const inside = NESTED.map(({ name, state, records }) => ({
    ...row(polisId, idOf(name), name, records.length),
    ...state,
  }));
  await file('projects.project.json').write(JSON.stringify([...inside, top]));
  const before = await file('events.json').json();
  const first = made('Сайт', { goal: undefined, customer: 'Клиника' });
  const rows = [
    ...eventsOf(OUTER, [first]),
    ...NESTED.flatMap(({ name, records }) =>
      eventsOf(idOf(name), records, name === 'Сделана' ? APP : undefined),
    ),
  ];
  await file('events.json').write(JSON.stringify([...before, ...rows]));
});

describe('App: вложенные цели готовыми строками', () => {
  it('в списке дел — только внешняя; вложенная открывается по id', async () => {
    const seen = await run('projects.listProjects', { polisId });
    expect(seen).toMatchObject([{ projectId: OUTER, state: 'open' }]);
    expect(seen).toHaveLength(1);
    for (const { name, state = {} } of NESTED) {
      const found = await run('projects.getProject', { projectId: idOf(name) });
      const standing = 'state' in state ? state.state : 'open';
      expect(found).toMatchObject({ name, state: standing });
    }
  });

  it('записи проходят проверку выкатки, история каждой открывается', async () => {
    const ids = [OUTER, ...NESTED.map(({ name }) => idOf(name))];
    await checkRecords(new EventFile(dir().file('events.json')), ids);
    const history = async (objectId: string) =>
      (await run('history.getHistory', { objectId })).records;

    expect(await history(OUTER)).toHaveLength(1);
    for (const { name, records } of NESTED) {
      const kinds = records.map(([kind]) => ({ kind }));
      expect(await history(idOf(name))).toMatchObject(kinds);
    }
    expect(await history(RETURNED)).toMatchObject([
      { goal, before: goal, check: 'Глазами', manager: byVera },
      { by: byLeader },
      { ready: words('Макет'), where: words('figma') },
      { words: words('Нет цен'), customer: 'Клиника' },
      { check: 'Глазами', was: { check: null } },
      { check: null, was: { check: 'Глазами' } },
    ]);
    const stopped = (await history(idOf('Остановлена с внешней'))).at(-1);
    expect(stopped).toMatchObject({ kind: 'stopped', stoppedWith: OUTER });
    expect(await history(DONE)).toMatchObject([
      { app: APP, happened: past },
      { app: APP, happened: past },
    ]);
  });

  it('работа идёт: обычную цель заводят и закрывают, слова возврата исправляют, вложенные целы', async () => {
    const rows = async (): Promise<{ uuid: string }[]> =>
      await file('projects.project.json').json();
    const nested = async () =>
      (await rows())
        .filter(({ uuid }) => uuid !== OUTER)
        .toSorted((a, b) => a.uuid.localeCompare(b.uuid));
    const before = await nested();

    const [projectId, about] = [testUuid('new'), { polisId, name: 'Реклама' }];
    const input = { projectId, ...about, result: 'Есть', managerId: LEADER };
    await run('projects.createProject', input, leader);
    const over = { projectId, words: 'Готово' };
    await run('projects.completeProject', over, leader);
    expect((await nested()).filter(({ uuid }) => uuid !== projectId)).toEqual(
      before,
    );

    const fix = { record: 4, field: 'words', text: 'Нет цен и сроков' };
    const said = { projectId: RETURNED, ...fix };
    await run('projects.correctWords', said, leader);
    const now = (await rows()).find(({ uuid }) => uuid === RETURNED);
    expect(now).toMatchObject({
      nested: {
        ...{ order: 1.5, step: 'started', submission: sent },
        returned: { words: { text: fix.text, previous: [words('Нет цен')] } },
      },
    });
    // Файл событий переписан целиком: поле, которого сервис не знает, цело.
    const events: object[] = await file('events.json').json();
    expect(events).toContainEqual(
      expect.objectContaining({
        objectId: idOf('Остановлена с внешней'),
        stoppedWith: OUTER,
      }),
    );
  });
});
