import { beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  type Caller,
  CoreErrors,
  GuestCaller,
  type Identified,
} from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { TaskJsonRepo } from '../../infra/task.json-repo';
import {
  as,
  fromApp,
  LEADER,
  OLEG,
  POLIS,
  PROJECT,
  T0,
  TEAM,
  VERA,
} from '../../project/uc/project-uc.fixture';
import {
  ALONE,
  AppTaskUcStand,
  BEHIND,
  DEV,
  FREE,
  KIND,
  NOWHERE,
  request,
  SCHOOL,
} from './app-task-uc.fixture';
import { SyncAppTasksUc } from './sync-app-tasks.uc';
import { OTHER_POLIS } from './task-uc.fixture';

let stand: AppTaskUcStand;
let uc: SyncAppTasksUc;
beforeEach(() => {
  stand = new AppTaskUcStand();
  uc = new SyncAppTasksUc(stand.deps, stand.module);
});

const item = (key: string, more: object = {}) => ({ ...request, key, ...more });
const sync = (
  items: readonly object[],
  app: string | undefined = SCHOOL,
  caller: Caller<Identified> = ALONE,
) => uc.handle({ kind: KIND, items } as never, caller, fromApp(app));
/** Открытая заявка с ключом; id — по ключу. */
const seeded = (key: string, more: object = {}) =>
  stand.seedApp({ uuid: testUuid(key), key, ...more });
const done = { opened: 0, closed: 0, refused: [] };

describe('SyncAppTasksUc', () => {
  it('открывает новое, приводит названное, закрывает остальное; повтор — 0 и 0', async () => {
    for (const key of ['same', 'renamed', 'gone']) seeded(key);
    const items = [
      item('same'),
      item('renamed', { text: 'Новое название' }),
      item('new', { polisId: OTHER_POLIS, since: T0 }),
    ];

    const res = expectOk(await sync(items, SCHOOL, BEHIND));
    expect(res).toEqual({ ...done, opened: 1, closed: 1 });
    expect(stand.written().sort()).toEqual([
      ...[
        ['gone', 'cancelled', 1],
        ['new', 'open', 0],
        ['renamed', 'open', 1],
      ],
    ]);
    const kinds = stand.past.map(({ name, payload }) => [
      ...[name, (payload as { app?: string }).app],
    ]);
    expect(kinds.sort()).toEqual([
      ['projects.task.appChanged', SCHOOL],
      ['projects.task.appClosed', SCHOOL],
      ['projects.task.appOpened', SCHOOL],
    ]);

    expect(expectOk(await sync(items))).toEqual(done);
    expect(stand.tasks.saved).toHaveLength(3);
  });

  it('пустой список закрывает всё этого вида; другой вид, другое приложение и поручение целы', async () => {
    for (const key of ['one', 'two']) seeded(key);
    seeded('kind', { kind: 'returnRequest' });
    seeded('app', { app: DEV, polisId: TEAM });
    stand.seedApp({ uuid: testUuid('over'), key: 'over' }, (task) =>
      task.close('done', T0),
    );
    stand.seedTask();
    expect(expectOk(await sync([]))).toEqual({ ...done, closed: 2 });
    expect(stand.written().map(([key]) => key)).toEqual(['one', 'two']);
  });

  it('негодные строки — в refused с кодом, остальные записаны', async () => {
    stand.seedOther({ uuid: PROJECT, polisId: OTHER_POLIS });
    stand.shut.add(OTHER_POLIS);
    const res = expectOk(
      await sync([
        item('team', { polisId: TEAM }),
        item('free', { polisId: FREE }),
        item('nowhere', { polisId: NOWHERE }),
        item('shut', { polisId: OTHER_POLIS }),
        item('elsewhere', { goalId: PROJECT }),
        item('no-goal', { goalId: testUuid('none') }),
        item('good'),
        item('fine'),
      ]),
    );
    expect(res).toEqual({
      ...{ opened: 2, closed: 0 },
      refused: [
        { key: 'team', code: 'ACCESS_DENIED' },
        { key: 'free', code: 'ACCESS_DENIED' },
        { key: 'nowhere', code: 'POLIS_NOT_FOUND' },
        { key: 'shut', code: 'POLIS_CLOSED' },
        { key: 'elsewhere', code: 'TASK_GOAL_ELSEWHERE' },
        { key: 'no-goal', code: 'PROJECT_NOT_FOUND' },
      ],
    });
    expect(stand.written().map(([key]) => key)).toEqual(['good', 'fine']);
  });

  it('полис спрошен раз, сколько бы строк ни было; без перемен больше его не зовут', async () => {
    for (const key of ['one', 'two']) seeded(key);
    expect(expectOk(await sync([item('one'), item('two')]))).toEqual(done);
    expect(stand.polis.received).toHaveLength(1);
  });

  it('полис закрыли, пока шла сверка, — негодна строка, а не вся сверка', async () => {
    seeded('gone');
    const own = await stand.tasks.findOpenByApp(SCHOOL, KIND);
    // Полисы сверка спрашивает последними: закрыли раньше — она это видит.
    spyOn(stand.tasks, 'findOpenByApp').mockImplementationOnce(async () => {
      stand.shut.add(POLIS);
      return own;
    });
    expect(expectOk(await sync([item('new')]))).toEqual({
      ...{ opened: 0, closed: 1 },
      refused: [{ key: 'new', code: 'POLIS_CLOSED' }],
    });
  });

  it('строка с целью — открыта в ней; переезд в «Текущие» помнит, откуда', async () => {
    stand.seed();
    const goal = { projectId: PROJECT, name: 'open-polis' };
    const inGoal = item('new', { goalId: PROJECT });
    expect(expectOk(await sync([inGoal]))).toEqual({ ...done, opened: 1 });
    expect(stand.tasks.saved).toMatchObject([{ goalId: PROJECT }]);
    expect(stand.past).toMatchObject([{ payload: { goal } }]);
    const asked = stand.polis.received.length;
    expect(expectOk(await sync([inGoal]))).toEqual(done);
    // Всё так и было: полис спрошен раз, до открытия дело не дошло.
    expect(stand.polis.received).toHaveLength(asked + 1);

    expect(expectOk(await sync([item('new')]))).toEqual(done);
    expect(stand.tasks.saved).toHaveLength(2);
    expect(stand.tasks.saved[1]?.goalId).toBeUndefined();
    expect(stand.past[1]).toMatchObject({
      name: 'projects.task.appChanged',
      payload: { goal: null, was: { goal } },
    });
  });

  it('цель — проект или закрыта: строка в refused', async () => {
    const [own, shut] = [testUuid('own-project'), testUuid('shut-goal')];
    stand.seedOther({ uuid: own, ownPolisId: TEAM });
    stand.seedOther({ uuid: shut }, (goal) => goal.stop('Так', LEADER, T0));
    const items = [
      item('own', { goalId: own }),
      item('shut', { goalId: shut }),
    ];
    expect(expectOk(await sync(items))).toEqual({
      ...done,
      refused: [
        { key: 'own', code: 'PROJECT_HAS_OWN_POLIS' },
        { key: 'shut', code: 'PROJECT_CLOSED' },
      ],
    });
    stand.expectNothingWritten();
  });

  it('перемен нет, а цель уже не годится, — строка в refused, задача цела', async () => {
    const [own, shut] = [testUuid('own-project'), testUuid('shut-goal')];
    stand.seedOther({ uuid: own, ownPolisId: TEAM });
    stand.seedOther({ uuid: shut }, (goal) => goal.stop('Так', LEADER, T0));
    seeded('own', { goal: { projectId: own, name: 'Проект' } });
    seeded('shut', { goal: { projectId: shut, name: 'Цель' } });
    const items = [
      item('own', { goalId: own }),
      item('shut', { goalId: shut }),
    ];
    expect(expectOk(await sync(items))).toEqual({
      ...done,
      refused: [
        { key: 'own', code: 'PROJECT_HAS_OWN_POLIS' },
        { key: 'shut', code: 'PROJECT_CLOSED' },
      ],
    });
    stand.expectNothingWritten();
  });

  it('всё разом: новая, правка, закрытая и отказ; события — у записанных, одной партией', async () => {
    for (const key of ['renamed', 'gone', 'held']) seeded(key);
    const put = spyOn(stand.ctx.app.outbox, 'put');
    const items = [
      item('new'),
      item('held', { text: 'Другое', polisId: TEAM }),
      item('renamed', { text: 'Новое название' }),
    ];
    expect(expectOk(await sync(items))).toEqual({
      ...{ opened: 1, closed: 1 },
      refused: [{ key: 'held', code: 'ACCESS_DENIED' }],
    });
    expect(put).toHaveBeenCalledTimes(1);
    const events = put.mock.calls.flatMap(([batch]) => batch);
    const saved = stand.tasks.saved.map(({ uuid, app }) => [uuid, app?.key]);
    const keyOf = new Map(saved as [string, string][]);
    expect(
      events.map(({ name, aggregateId }) => [
        ...[name.split('.').at(-1), keyOf.get(aggregateId)],
      ]),
    ).toEqual([
      ...[['appOpened', 'new'], ...[VERA, OLEG].map(() => ['opened', 'new'])],
      ['appChanged', 'renamed'],
      ...[
        ['appClosed', 'gone'],
        ['settled', 'gone'],
      ],
    ]);
  });

  it('тихо: новых вестей нет, а о закрытой — есть', async () => {
    seeded('gone');
    const put = spyOn(stand.ctx.app.outbox, 'put');
    const input = { kind: KIND, items: [item('new')], quiet: true };
    expectOk(await uc.handle(input, ALONE, fromApp(SCHOOL)));
    const names = put.mock.calls.flatMap(([batch]) => batch.map((e) => e.name));
    expect(names).toEqual([
      'projects.task.appOpened',
      'projects.task.appClosed',
      'projects.task.settled',
    ]);
  });

  it('история не записалась — ошибка; задачи уже записаны, и повтор её не вернёт', async () => {
    seeded('gone');
    spyOn(stand.ctx.app.outbox, 'put').mockRejectedValueOnce(
      new Error('диск полон'),
    );
    expectErr(await sync([item('new')]), 'SERVER_INTERNAL');
    expect(stand.written().map(([key]) => key)).toEqual(['new', 'gone']);
    expect(expectOk(await sync([item('new')]))).toEqual(done);
    expect(stand.past).toEqual([]);
  });

  it('строка негодна, а её задача открыта — задача остаётся как была', async () => {
    seeded('held');
    stand.owners = { [POLIS]: DEV };
    const res = expectOk(await sync([item('held', { text: 'Другое' })]));
    const refused = [{ key: 'held', code: 'ACCESS_DENIED' }];
    expect(res).toEqual({ ...done, refused });
    stand.expectNothingWritten();
    // А не названную закрывает, хоть хозяин и сменился.
    expect(expectOk(await sync([]))).toEqual({ ...done, closed: 1 });
  });

  it('сосед не ответил — отказ всей сверки: ни открыть, ни закрыть', async () => {
    seeded('gone');
    stand.polis.answer(GetPolisUcDef, () =>
      CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'polis' }),
    );
    expectErr(await sync([item('new')]), 'SERVICE_UNAVAILABLE');
    stand.expectNothingWritten();
  });

  it('задачи не записались — ошибка, событий нет; повтор делает всё', async () => {
    seeded('renamed');
    seeded('gone');
    const items = [item('new'), item('renamed', { text: 'Новое название' })];
    spyOn(stand.tasks, 'saveAll').mockRejectedValueOnce(new Error('сбой'));
    expectErr(await sync(items), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
    expect(expectOk(await sync(items))).toEqual({
      ...{ ...done, opened: 1, closed: 1 },
    });
    expect(expectOk(await sync(items))).toEqual(done);
  });

  it('ключ повторён, строка негодна по форме — INPUT_VALIDATION с её местом, ничего не записано', async () => {
    seeded('gone');
    const twice = expectErr(
      await sync([item('a'), item('b'), item('a', { personIds: [VERA] })]),
      'INPUT_VALIDATION',
    );
    expect(JSON.stringify(twice.payload)).toContain('Ключ повторён');
    const bad = [
      ...[item('a'), item('b', { personIds: [] })],
      item('c', { text: 'я'.repeat(501) }),
    ];
    const { issues } = expectErr(await sync(bad), 'INPUT_VALIDATION').payload;
    expect(issues.map(({ path }) => path)).toEqual([
      ...['items.1.personIds', 'items.2.text'],
    ]);
    stand.expectNothingWritten();
  });

  it('безымянное — ACCESS_DENIED; человек, гость — UNAUTHORIZED', async () => {
    const input = { kind: KIND, items: [] };
    const res = await uc.handle(input, ALONE, fromApp());
    expect(expectErr(res, 'ACCESS_DENIED').payload.rule).toBe('ownerAlone');
    for (const by of [as(LEADER), new GuestCaller<Identified>()]) {
      expectErr(await sync([], SCHOOL, by), 'UNAUTHORIZED');
    }
  });
});

describe('SyncAppTasksUc: файл задач', () => {
  /** Файл задач, который считает обращения. */
  const counted = () => {
    let rows: unknown;
    const count = { reads: 0, writes: 0 };
    const file = {
      read: async () => {
        count.reads += 1;
        return rows;
      },
      write: async (next: unknown) => {
        count.writes += 1;
        rows = next;
      },
    };
    const taskRepo = new TaskJsonRepo(file);
    uc = new SyncAppTasksUc({ ...stand.deps, taskRepo }, stand.module);
    return { count, file, repo: taskRepo };
  };
  const keys = (from: number, count: number) =>
    Array.from({ length: count }, (_, at) => `k${from + at}`);

  it('обращений столько же, сколько бы строк ни было', async () => {
    for (const size of [1, 40]) {
      const { count } = counted();
      const old = keys(0, size * 2).map((key) => item(key));
      expect(expectOk(await sync(old)).opened).toBe(size * 2);
      Object.assign(count, { reads: 0, writes: 0 });
      // Половина прежних — с другим текстом, половина не названа, новые.
      const items = [
        ...keys(0, size).map((key) => item(key, { text: 'Другое' })),
        ...keys(size * 2, size).map((key) => item(key)),
      ];
      expect(expectOk(await sync(items))).toEqual({
        ...{ ...done, opened: size, closed: size },
      });
      // Прочесть свои; сверить версии и записать.
      expect(count).toEqual({ reads: 2, writes: 1 });
    }
  });

  it('одну из задач изменили параллельно — VERSION_CONFLICT, не записано ничего', async () => {
    const { count, repo } = counted();
    expectOk(await sync([item('one'), item('two')]));
    const find = repo.findOpenByApp.bind(repo);
    spyOn(repo, 'findOpenByApp').mockImplementationOnce(async (app, kind) => {
      const own = await find(app, kind);
      const [, rival] = await find(app, kind);
      if (rival?.close('done', T0).ok) await repo.save(rival);
      return own;
    });
    const put = spyOn(stand.ctx.app.outbox, 'put');
    const writes = count.writes + 1;
    expectErr(await sync([item('new')]), 'VERSION_CONFLICT');
    // Одна запись — соперника.
    expect(count.writes).toBe(writes);
    expect(put).not.toHaveBeenCalled();
    const open = await repo.findOpenByApp(SCHOOL, KIND);
    expect(open.map(({ app }) => app?.key)).toEqual(['one']);
  });
});
