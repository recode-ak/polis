import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  type Caller,
  CoreErrors,
  GuestCaller,
  type Identified,
} from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  as,
  fromApp,
  LEADER,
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
    const kinds = stand.ctx.published.map(({ name, payload }) => [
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

  it('негодные строки — в refused с кодом, остальные записаны; полис спрошен раз', async () => {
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
    const asked = stand.polis.received.filter(
      ({ def }) => def === GetPolisUcDef,
    );
    expect(asked).toHaveLength(5);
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

  it('сбой посреди записи — повтор доводит, вторых задач нет', async () => {
    seeded('renamed');
    seeded('gone');
    const items = [item('new'), item('renamed', { text: 'Новое название' })];
    stand.tasks.failOn(testUuid('gone'));
    expectErr(await sync(items), 'SERVER_INTERNAL');
    expect(stand.written().length).toBeGreaterThan(0);

    const rows = stand.tasks.saved;
    const again = new AppTaskUcStand();
    for (const key of ['renamed', 'gone']) {
      again.seedApp({ uuid: testUuid(key), key });
    }
    again.tasks.seed(...rows);
    stand = again;
    uc = new SyncAppTasksUc(stand.deps, stand.module);
    const { closed } = expectOk(await sync(items));
    expect(closed).toBe(1);
    expect(expectOk(await sync(items))).toEqual(done);
    const open = await stand.tasks.findOpenByApp(SCHOOL, KIND);
    expect(open.map((task) => task.app?.key).sort()).toEqual([
      ...['new', 'renamed'],
    ]);
  });

  it('ключ повторён, людей нет — INPUT_VALIDATION, ничего не записано', async () => {
    seeded('gone');
    const twice = expectErr(
      await sync([item('a'), item('b'), item('a', { personIds: [VERA] })]),
      'INPUT_VALIDATION',
    );
    expect(JSON.stringify(twice.payload)).toContain('Ключ повторён');
    expectErr(await sync([item('a', { personIds: [] })]), 'INPUT_VALIDATION');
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
