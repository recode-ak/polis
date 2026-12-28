import { beforeEach, describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EventFile } from '@polis/be-app';
import { checkRecords } from '@polis/be-history';
import {
  GuestCaller,
  type Identified,
  SystemCaller,
  Trace,
  UserCaller,
} from 'dmg-core';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import * as v from 'valibot';
import { App } from './app';

// Задачи — приложение целиком, данные на диске. Каждый шаг — новое
// приложение, как новый процесс.

const dir = useTempDir('app-tasks-');
const T0 = Date.UTC(2027, 0, 11);
const [LEADER, VERA] = [testUuid('nurbolat'), testUuid('vera')];
const TASK = testUuid('task');
const leader = { personId: LEADER, name: 'Нурболат' };
const vera = { personId: VERA, name: 'Вера' };
const people = [leader, vera].map(({ personId, name }, at) =>
  person({ uuid: personId, name, telegramId: 1001 + at }),
);

const send = (
  path: string,
  input: object,
  by = LEADER,
  trace = testTrace(),
) => {
  const [module = '', uc = ''] = path.split('.');
  return new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => T0 },
  ).dispatchByName(module, { uc, input }, new UserCaller({ uuid: by }), trace);
};
const act = async <T = object>(path: string, input: object, by = LEADER) =>
  expectOk(await send(path, input, by)) as T;
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
const stored = () => Bun.file(dir().file('projects.task.json')).json();
const history = async () =>
  plain(await act('history.getHistory', { objectId: TASK }));

let polisId: string;
beforeEach(async () => {
  const basis = 'так решили';
  const made = { name: 'u7-dev', leaderId: LEADER, basis };
  ({ polisId } = await act('polis.registerPolis', made));
  const member = { polisId, personId: VERA, voice: false, basis };
  await act('polis.acceptMember', member);
});

const create = () => {
  const content = { polisId, text: 'Позвонить', due: '2027-01-15' };
  const input = { taskId: TASK, ...content, assigneeId: VERA };
  return act('projects.createTask', input);
};

describe('App: задачи', () => {
  it('поставили и выполнили — на диске, в ответах и в истории по id задачи', async () => {
    const mine = () => act('projects.listPersonTasks', { personId: VERA });
    // Файла задач ещё нет: каталог прежней версии открывается.
    expect(await Bun.file(dir().file('projects.task.json')).exists()).toBe(
      false,
    );
    expect(await mine()).toEqual([]);

    expect(await create()).toEqual({ taskId: TASK });
    expect(await mine()).toMatchObject([{ taskId: TASK, state: 'active' }]);
    await act('projects.completeTask', { taskId: TASK }, VERA);

    expect(await stored()).toMatchObject([
      {
        ...{ uuid: TASK, polisId, state: 'done', authorId: LEADER },
        ...{ due: '2027-01-15', closed: { record: 2, by: VERA, at: T0 } },
      },
    ]);
    expect(await mine()).toEqual([]);
    expect(plain(await act('projects.getTask', { taskId: TASK }))).toEqual({
      ...{ taskId: TASK, polis: { polisId, name: 'u7-dev' } },
      ...{ text: 'Позвонить', due: '2027-01-15', author: leader },
      assignee: { person: vera, how: 'assigned', at: T0, left: false },
      ...{ vacant: false, state: 'done', since: T0 },
      closed: { by: vera, at: T0 },
    });
    expect(await history()).toEqual({
      object: 'task',
      records: [
        {
          ...{ kind: 'created', no: 1, at: T0, by: leader, polisId },
          ...{ text: 'Позвонить', due: '2027-01-15', assignee: vera },
        },
        { kind: 'completed', no: 2, at: T0, by: vera },
      ],
    });
  });

  it('два «выполнена» разом — одно прошло, другому TASK_CLOSED, событие одно', async () => {
    await create();
    const complete = (by: string) =>
      send('projects.completeTask', { taskId: TASK }, by);

    const results = await Promise.all([complete(VERA), complete(LEADER)]);

    const denied = results.filter((res) => !res.ok);
    expect(denied).toHaveLength(1);
    for (const res of denied) {
      expect(expectErr(res, 'TASK_CLOSED').payload).toEqual({ state: 'done' });
    }
    expect((await history()).records).toHaveLength(2);
  });

  it('список: взял один, отказался — ждёт другого; на диске, в ответе и в истории', async () => {
    const personIds = [VERA, LEADER];
    const content = { polisId, text: 'Позвонить', personIds };
    await act('projects.createTask', { taskId: TASK, ...content });
    await act('projects.takeTask', { taskId: TASK }, VERA);
    const why = { taskId: TASK, reason: 'Уезжаю' };
    await act('projects.declineTask', why, VERA);
    await act('projects.takeTask', { taskId: TASK });
    await act('projects.changeTask', { taskId: TASK, due: '2027-02-01' });
    await act('projects.assignTask', { ...why, assigneeId: VERA });

    expect(await stored()).toMatchObject([
      { state: 'active', assignee: { personId: VERA, how: 'assigned' } },
    ]);
    const reason = { text: 'Уезжаю', at: T0 };
    const by = (no: number, person: object) => ({ no, at: T0, by: person });
    const said = { polisId, text: 'Позвонить', people: [vera, leader] };
    expect((await history()).records).toEqual([
      { kind: 'created', ...by(1, leader), ...said },
      { kind: 'taken', ...by(2, vera) },
      { kind: 'declined', ...by(3, vera), reason, waits: true },
      { kind: 'taken', ...by(4, leader) },
      {
        ...{ kind: 'changed', ...by(5, leader) },
        ...{ due: '2027-02-01', was: { due: null } },
      },
      {
        ...{ kind: 'assigned', ...by(6, leader), reason, assignee: vera },
        was: { assignee: leader, people: [leader] },
      },
    ]);
  });

  it('взяли двое разом — один успех, второму TASK_TAKEN с id первого', async () => {
    const personIds = [VERA, LEADER];
    const content = { polisId, text: 'Позвонить', personIds };
    await act('projects.createTask', { taskId: TASK, ...content });
    const take = (by: string) =>
      send('projects.takeTask', { taskId: TASK }, by);

    const results = await Promise.all([take(VERA), take(LEADER)]);

    const [row] = (await stored()) as { assignee: { personId: string } }[];
    const denied = results.filter((res) => !res.ok);
    expect(denied).toHaveLength(1);
    for (const res of denied) {
      const { payload } = expectErr(res, 'TASK_TAKEN');
      expect(payload).toEqual({ assigneeId: row?.assignee.personId });
    }
    const { records } = await history();
    expect(records.map(({ kind }: { kind: string }) => kind)).toEqual([
      ...['created', 'taken'],
    ]);
  });

  it('взять и отменить разом — отменена, взявший узнаёт об этом', async () => {
    const taskIds = [testUuid('first'), testUuid('second')] as const;
    const take = (taskId: string) =>
      send('projects.takeTask', { taskId }, VERA);
    const cancel = (taskId: string) =>
      send('projects.cancelTask', { taskId, reason: 'Не нужно' });
    // Кто первый — не обещано: пробуем оба порядка.
    const tries = [
      [taskIds[0], () => [take(taskIds[0]), cancel(taskIds[0])]],
      [taskIds[1], () => [cancel(taskIds[1]), take(taskIds[1])]],
    ] as const;
    for (const [taskId, both] of tries) {
      const content = { polisId, text: 'Позвонить', personIds: [VERA] };
      await act('projects.createTask', { taskId, ...content });
      const results = await Promise.all(both());

      const denied = results.flatMap((res) => (res.ok ? [] : [res.error.code]));
      const { state, assignee } = await act<{
        state: string;
        assignee?: object;
      }>('projects.getTask', { taskId });
      expect(state).toBe('cancelled');
      expect(denied).toEqual(assignee ? [] : ['TASK_CLOSED']);
    }
  });

  it('взять и сменить людей разом — делает названный последним', async () => {
    const taskIds = [testUuid('first'), testUuid('second')] as const;
    const take = (taskId: string) =>
      send('projects.takeTask', { taskId }, VERA);
    const assign = (taskId: string) =>
      send('projects.assignTask', {
        ...{ taskId, assigneeId: LEADER, reason: 'Вера занята' },
      });
    // Кто первый — не обещано: пробуем оба порядка.
    const tries = [
      [taskIds[0], () => [take(taskIds[0]), assign(taskIds[0])]],
      [taskIds[1], () => [assign(taskIds[1]), take(taskIds[1])]],
    ] as const;
    for (const [taskId, both] of tries) {
      const content = { polisId, text: 'Позвонить', personIds: [VERA] };
      await act('projects.createTask', { taskId, ...content });
      const results = await Promise.all(both());

      const denied = results.flatMap((res) => (res.ok ? [] : [res.error.code]));
      expect(plain(await act('projects.getTask', { taskId }))).toMatchObject({
        ...{ state: 'active' },
        assignee: { person: leader, how: 'assigned' },
      });
      const { records } = plain(
        await act('history.getHistory', { objectId: taskId }),
      );
      const kinds = records.map(({ kind }: { kind: string }) => kind);
      // Веру уже сменили — в задаче её нет, и взять она не вправе.
      expect([
        [[], ['created', 'taken', 'assigned']],
        [['ACCESS_DENIED'], ['created', 'assigned']],
      ]).toContainEqual([denied, kinds]);
    }
  });

  it('цель и задача разом: закрыть и поставить, закрыть и переместить — проходит одно', async () => {
    const makeGoal = async (name: string) =>
      (
        await act<{ projectId: string }>('projects.createProject', {
          ...{ polisId, name, result: 'Работает', managerId: VERA },
        })
      ).projectId;
    const stop = (projectId: string) =>
      send('projects.stopProject', { projectId, reason: 'Передумали' });
    const put = (goalId: string) => {
      const said = { polisId, text: 'Вёрстка', assigneeId: VERA };
      return send('projects.createTask', { ...said, goalId });
    };
    const move = (goalId: string) =>
      send('projects.moveTask', { taskId: TASK, goalId });
    await create();

    // Команды идут по одной, а кто первый — не обещано: пробуем оба порядка.
    const tries = [
      ['Раз', (goal: string) => [stop(goal), put(goal)]],
      ['Два', (goal: string) => [put(goal), stop(goal)]],
      ['Три', (goal: string) => [stop(goal), move(goal)]],
      ['Четыре', (goal: string) => [move(goal), stop(goal)]],
    ] as const;
    for (const [name, both] of tries) {
      const goalId = await makeGoal(name);
      const results = await Promise.all(both(goalId));

      const denied = results.flatMap((res) => (res.ok ? [] : [res.error.code]));
      expect([name, denied]).toEqual([name, [expect.any(String)]]);
      const { state } = await act<{ state: string }>('projects.getProject', {
        projectId: goalId,
      });
      const inside = await act<{ state: string }[]>('projects.listTasks', {
        ...{ polisId, goalId },
      });
      // Либо цель закрыта и пуста, либо открыта и с задачей.
      const seen = [denied[0], state, inside.length];
      expect([
        ['PROJECT_CLOSED', 'stopped', 0],
        ['PROJECT_INSIDE_OPEN', 'open', 1],
      ]).toContainEqual(seen as [string, string, number]);
    }
  });

  const said = { taskId: TASK, result: 'Напечатано', managerId: VERA };
  const grow = (input: object = {}) =>
    send('projects.turnIntoGoal', { ...said, ...input });
  const goals = () =>
    act<{ projectId: string }[]>('projects.listProjects', { polisId });
  /** Записи читаются — тем же путём, что и перед выкаткой. */
  const readable = (ids: readonly string[]) =>
    checkRecords(new EventFile(dir().file('events.json')), ids);

  it('два «сделать целью» разом — цель одна, второму TASK_CLOSED с её id', async () => {
    await create();

    const results = await Promise.all([grow(), grow({ name: 'Иначе' })]);

    const [goal, ...more] = plain(await goals());
    expect(more).toEqual([]);
    const { projectId } = goal;
    const denied = results.filter((res) => !res.ok);
    expect(denied).toHaveLength(1);
    for (const res of denied) {
      const { payload } = expectErr(res, 'TASK_CLOSED');
      expect(payload).toEqual({ state: 'became', projectId });
    }
    const now = await act('projects.getCurrent', { polisId });
    expect(plain(now)).toEqual({ goals: [goal], tasks: [] });
    expect(goal).toMatchObject({ current: true, due: '2027-01-15' });
    expect((await history()).records.at(-1)).toEqual({
      ...{ kind: 'became', no: 2, at: T0, by: leader, projectId },
    });
    const own = await act('history.getHistory', { objectId: projectId });
    expect(plain(own).records).toMatchObject([
      {
        ...{ kind: 'created', current: true, manager: vera },
        fromTask: { taskId: TASK, text: 'Позвонить' },
      },
    ]);
    await readable([TASK, projectId]);
  });

  it('сделать целью и выполнить разом — одно прошло, второму TASK_CLOSED', async () => {
    const taskIds = [testUuid('first'), testUuid('second')] as const;
    const done = (taskId: string) =>
      send('projects.completeTask', { taskId }, VERA);
    // Кто первый — не обещано: пробуем оба порядка.
    const tries = [
      [taskIds[0], () => [grow({ taskId: taskIds[0] }), done(taskIds[0])]],
      [taskIds[1], () => [done(taskIds[1]), grow({ taskId: taskIds[1] })]],
    ] as const;
    for (const [taskId, both] of tries) {
      const text = `Позвонить ${taskId}`;
      const content = { polisId, text, assigneeId: VERA };
      await act('projects.createTask', { taskId, ...content });
      const before = (await goals()).length;

      const results = await Promise.all(both());

      const denied = results.flatMap((res) => (res.ok ? [] : [res.error.code]));
      const { state } = await act<{ state: string }>('projects.getTask', {
        taskId,
      });
      expect([denied, state, (await goals()).length - before]).toEqual(
        state === 'became'
          ? [['TASK_CLOSED'], 'became', 1]
          : [['TASK_CLOSED'], 'done', 0],
      );
      await readable([taskId]);
    }
  });
});

/** Закрытая задача в `getTask` и списках, какой её знает `v0.16.0`: без слов. */
const OldClosedTask = v.object({
  state: v.string(),
  closed: v.object({
    at: v.number(),
    by: v.object({ personId: v.string(), name: v.string() }),
  }),
});

describe('App: слова закрытой задачи', () => {
  it('v0.16.0 читает задачу со словами и со следом стёртых', async () => {
    const task = { taskId: TASK };
    const read = async () => {
      const mine = { personId: LEADER };
      const answers = [
        await act('projects.getTask', task),
        ...(await act<object[]>('projects.listTasks', { polisId })),
        ...(await act<object[]>('projects.listAuthoredTasks', mine)),
      ];
      return v.parse(v.array(OldClosedTask), answers);
    };
    const known = { state: 'done', closed: { by: vera, at: T0 } };
    await create();
    await act('projects.completeTask', { ...task, words: 'Приняли' }, VERA);
    expect(await read()).toEqual([known, known, known]);
    await act('projects.eraseTaskWords', task, VERA);
    expect(await read()).toEqual([known, known, known]);
  });

  /** Файлы каталога данных, где лежит этот текст, — все, и журнал операций. */
  const keeping = (text: string) =>
    readdirSync(dir().path, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .filter((path) => readFileSync(path).includes(text))
      .map((path) => path.slice(dir().path.length + 1));

  it('закрыли со словами, поправили, стёрли — ни в одном файле их нет, и в oplog/', async () => {
    const [first, second, denied] = ['Дозвонилась', 'Приняли', 'Чужое'];
    await create();
    await act('projects.completeTask', { taskId: TASK, words: first }, VERA);
    await act('projects.sayTaskWords', { taskId: TASK, text: second }, VERA);
    const alien = { taskId: TASK, text: denied };
    expectErr(await send('projects.sayTaskWords', alien), 'ACCESS_DENIED');
    const long = { taskId: TASK, text: denied.repeat(1000) };
    const res = await send('projects.sayTaskWords', long, VERA);
    expectErr(res, 'INPUT_VALIDATION');

    // Пока не стёрты — лежат в самой задаче, и только в ней.
    expect([first, second, denied].map(keeping)).toEqual([
      ...[['projects.task.json'], ['projects.task.json'], []],
    ]);
    // Журнал операций пишется: иначе искать в нём было бы нечего.
    expect(keeping('sayTaskWords')).toEqual(['oplog/2027-01-11.jsonl']);

    await act('projects.eraseTaskWords', { taskId: TASK }, VERA);
    expect([first, second].map(keeping)).toEqual([[], []]);
    const [{ closed }] = await stored();
    expect(closed).toEqual({ record: 2, by: VERA, at: T0, wordsErasedAt: T0 });
    // Номер последней записи прежний: история сходится с задачей.
    expect((await history()).records).toHaveLength(2);
    await checkRecords(new EventFile(dir().file('events.json')), [TASK]);
  });
});

describe('App: задачи приложения', () => {
  const nobody = new SystemCaller<Identified>({
    ...{ module: 'lessons', kind: 'job', name: 'sync' },
  });
  const channel = { name: 'open-school' };
  const app = () =>
    new App(
      { mode: 'test', dataDir: dir().path, users: { people } },
      { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => T0 },
    );
  const said = (on: App, uc: string, input: object) =>
    on.dispatchByName(
      'projects',
      { uc, input },
      nobody,
      Trace.fromRequest({ requestId: `r-${uc}`, channel }),
    );
  const say = async (uc: string, input: object) =>
    expectOk(await said(app(), uc, input));

  /** Человек — из самой школы. */
  const inSchool = (path: string, input: object) =>
    send(path, input, LEADER, Trace.fromRequest({ requestId: path, channel }));

  const FLOW = testUuid('flow-project');
  let flow: string;
  const item = (key: string) => ({
    ...{ key, refs: { groupId: 'g1' }, text: `Заявка ${key}` },
    ...{ personIds: [VERA], polisId: flow },
  });
  beforeEach(async () => {
    const place = { parentId: polisId, kind: 'project', leaderId: LEADER };
    flow = testUuid('flow');
    const made = { ...place, polisId: flow, name: 'Поток' };
    const input = { ...made, basis: 'Набор', ownerApp: channel.name };
    await act('polis.foundPolis', input);
    const work = { polisId, projectId: FLOW, ownPolisId: flow };
    const about = { ...work, name: 'Поток', result: 'Прошёл' };
    await act('projects.createProject', about);
  });

  it('открыло, поправило, закрыло — на диске, в ответах, в истории; снимок читается', async () => {
    const about = { kind: 'joinRequest', ...item('k1') };
    const opened = await say('openAppTask', { ...about, expiresAt: T0 + 5 });
    const { taskId } = opened as { taskId: string };
    expect(opened).toEqual({ taskId, openedFor: [VERA] });

    const stop = { projectId: FLOW, reason: 'Поток окончен' };
    const res = await inSchool('projects.stopProject', stop);
    const row = { taskId, text: 'Заявка k1', personIds: [VERA] };
    const name = channel.name;
    const held = expectErr(res, 'PROJECT_INSIDE_OPEN').payload;
    expect(held).toMatchObject({
      tasks: [{ ...row, app: { name, kind: 'joinRequest', key: 'k1' } }],
    });

    await say('openAppTask', { ...about, text: 'Заявка' });
    const outcome = { kind: 'joinRequest', key: 'k1', outcome: 'expired' };
    expect(await say('closeAppTask', outcome)).toEqual({ closed: true });
    expect(await say('closeAppTask', outcome)).toEqual({ closed: false });

    const [task] = await stored();
    const { kind, key, refs } = about;
    expect(task).toMatchObject({
      ...{ uuid: taskId, state: 'expired', text: 'Заявка' },
      ...{ app: { name, kind, key, refs }, closed: { record: 3, at: T0 } },
    });
    expect(task).not.toHaveProperty('authorId');
    expect(task.closed).not.toHaveProperty('by');
    expect(
      plain(await act('history.getHistory', { objectId: taskId })),
    ).toEqual({
      object: 'task',
      records: [
        {
          ...{ kind: 'appOpened', no: 1, at: T0, app: name, polisId: flow },
          ...{ taskKind: kind, key, refs, text: 'Заявка k1', people: [vera] },
          expiresAt: T0 + 5,
        },
        {
          ...{ kind: 'appChanged', no: 2, at: T0, app: name },
          ...{ text: 'Заявка', expiresAt: null },
          was: { text: 'Заявка k1', expiresAt: T0 + 5 },
        },
        { kind: 'appClosed', no: 3, at: T0, app: name, outcome: 'expired' },
      ],
    });
    // То же, что смотрят перед копией и при выкатке.
    await checkRecords(new EventFile(dir().file('events.json')), [taskId]);
    expectOk(await inSchool('projects.stopProject', stop));
  });

  it('что мешает закрыть полис: видно чтением, то же в отказе; закрыли — свободен', async () => {
    const opened = await say('openAppTask', { kind: 'review', ...item('k1') });
    const { taskId } = opened as { taskId: string };
    const errand = { taskId: TASK, polisId: flow, text: 'Собрать отзывы' };
    expectOk(
      await inSchool('projects.createTask', { ...errand, assigneeId: LEADER }),
    );
    const review = { name: channel.name, kind: 'review', key: 'k1' };
    const read = async (uc: string, input: object) => {
      const guest = await app().dispatchByName(
        ...([
          'projects',
          { uc, input },
          new GuestCaller(),
          testTrace(),
        ] as const),
      );
      return plain(expectOk(guest));
    };

    const seen = await read('listTasks', { polisId: flow });
    expect(seen).toMatchObject([
      { taskId, text: 'Заявка k1', people: [{ person: vera }], app: review },
      { ...{ taskId: TASK, text: errand.text }, assignee: { person: leader } },
    ]);
    const stop = { projectId: FLOW, reason: 'Поток окончен' };
    const res = await inSchool('projects.stopProject', stop);
    expect(expectErr(res, 'PROJECT_INSIDE_OPEN').payload).toMatchObject({
      tasks: [
        { taskId, text: 'Заявка k1', personIds: [VERA], app: review },
        { taskId: TASK, text: errand.text, personIds: [LEADER] },
      ],
    });

    expect(await read('listAppTasks', { app: channel.name })).toMatchObject([
      { taskId, polis: { polisId: flow, name: 'Поток' } },
    ]);
    const mine = { personId: LEADER };
    expect(await read('listAuthoredTasks', mine)).toMatchObject([
      { taskId: TASK, state: 'active' },
    ]);

    await say('closeAppTask', { kind: 'review', key: 'k1', outcome: 'done' });
    expectOk(await inSchool('projects.completeTask', { taskId: TASK }));
    expect(await read('listAppTasks', { app: channel.name })).toEqual([]);
    const left = await read('listTasks', { polisId: flow });
    expect(left.every((one: { closed?: object }) => one.closed)).toBe(true);
    expectOk(await inSchool('projects.stopProject', stop));
    // Полис закрыт, а поручение в «Я поручил» осталось.
    expect(await read('listAuthoredTasks', mine)).toMatchObject([
      { taskId: TASK, state: 'done', closed: { by: leader } },
    ]);
  });

  const NEXT = testUuid('next-flow');
  const NEXT_WORK = testUuid('next-flow-project');
  /** Ещё один поток рядом: полис и его дело. */
  const foundNext = async (ownerApp: string) => {
    const place = { parentId: polisId, kind: 'project', leaderId: LEADER };
    const made = { ...place, polisId: NEXT, name: 'Второй поток' };
    await act('polis.foundPolis', { ...made, basis: 'Набор', ownerApp });
    const work = { polisId, projectId: NEXT_WORK, ownPolisId: NEXT };
    const about = { ...work, name: 'Второй поток', result: 'Прошёл' };
    await act('projects.createProject', about);
  };
  const kind = 'joinRequest';
  const stop = (projectId: string) =>
    inSchool('projects.stopProject', { projectId, reason: 'Окончен' });

  it.each([
    ['openAppTask', (row: object) => ({ kind, ...row }), { openedFor: [] }],
    [
      'syncAppTasks',
      (row: object) => ({ kind, items: [row] }),
      { opened: 0, closed: 0, refused: [] },
    ],
  ] as const)(
    '%s: полис другой, хозяин тот же — задача переехала, id и since прежние',
    async (uc, inputOf, answer) => {
      await foundNext(channel.name);
      const row = { ...item('k1'), since: T0 - 5 };
      const opened = await say('openAppTask', { kind, ...row });
      const { taskId } = opened as { taskId: string };

      const moved = { ...row, polisId: NEXT, since: T0 };
      expect(await say(uc, inputOf(moved))).toMatchObject(answer);

      expect(await stored()).toMatchObject([
        { uuid: taskId, polisId: NEXT, state: 'open', app: { since: T0 - 5 } },
      ]);
      const past = plain(await act('history.getHistory', { objectId: taskId }));
      expect(past.records.slice(1)).toEqual([
        {
          ...{ kind: 'appChanged', no: 2, at: T0, app: channel.name },
          ...{ polisId: NEXT, was: { polisId: flow } },
        },
      ]);
      // Прежний полис свободен, держит новый.
      const { payload } = expectErr(
        await stop(NEXT_WORK),
        'PROJECT_INSIDE_OPEN',
      );
      expect(payload).toMatchObject({ tasks: [{ taskId }] });
      expectOk(await stop(FLOW));
    },
  );

  it('новый полис ведёт другое приложение — отказ, задача на прежнем месте', async () => {
    await foundNext('u7-dev');
    await say('openAppTask', { kind, ...item('k1') });
    const before = await stored();

    const row = { ...item('k1'), polisId: NEXT };
    const res = await said(app(), 'openAppTask', { kind, ...row });
    expectErr(res, 'ACCESS_DENIED');
    expect(await say('syncAppTasks', { kind, items: [row] })).toEqual({
      ...{ opened: 0, closed: 0 },
      refused: [{ key: 'k1', code: 'ACCESS_DENIED' }],
    });
    expect(await stored()).toEqual(before);
    expectErr(await stop(FLOW), 'PROJECT_INSIDE_OPEN');
  });

  it('человека не знает сервис людей — приняли, чтения отдают его без имени', async () => {
    const personId = testUuid('nobody-knows');
    const row = (key: string) => ({ ...item(key), personIds: [personId] });
    const opened = await say('openAppTask', { kind, ...row('k1') });
    expect(opened).toMatchObject({ openedFor: [personId] });
    const items = [row('k1'), row('k2')];
    expect(await say('syncAppTasks', { kind, items })).toEqual({
      ...{ opened: 1, closed: 0, refused: [] },
    });

    const { taskId } = opened as { taskId: string };
    const read = async (path: string, input: object) =>
      plain(await act(path, input));
    const people = [{ person: { personId }, left: false }];
    const task = await read('projects.getTask', { taskId });
    expect(task).toMatchObject({ taskId, vacant: false });
    expect(task.people).toEqual(people);
    const list = await read('projects.listTasks', { polisId: flow });
    const { tasks } = await read('projects.getCurrent', { polisId: flow });
    for (const shown of [list, tasks]) {
      expect(shown.map((one: typeof task) => one.people)).toEqual([
        ...[people, people],
      ]);
    }
    const mine = await read('projects.listPersonTasks', { personId });
    expect(mine).toHaveLength(2);
    const { records } = await read('history.getHistory', { objectId: taskId });
    expect(records[0].people).toEqual([{ personId }]);
  });

  it('две сверки разом — задачи не раздваиваются', async () => {
    const items = ['k1', 'k2'].map(item);
    const input = { kind: 'joinRequest', items };
    const on = app();
    const both = await Promise.all([
      said(on, 'syncAppTasks', input),
      said(on, 'syncAppTasks', input),
    ]);
    const opened = both.map(
      (res) => (expectOk(res) as { opened: number }).opened,
    );
    expect(opened.sort()).toEqual([0, 2]);
    expect(await stored()).toHaveLength(2);
  });
});
