import { beforeEach, describe, expect, it } from 'bun:test';
import type { Caller, Identified } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  as,
  fromApp,
  GULNARA,
  MARAT,
  OLEG,
  POLIS,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { createProjectsModule } from '../../projects.module';
import {
  ALONE,
  AppTaskUcStand,
  DEV,
  KIND,
  request,
  SCHOOL,
} from './app-task-uc.fixture';
import { OTHER_POLIS, TASK } from './task-uc.fixture';

// Вести о задаче: поручение — хозяину полиса, своя — открывшему приложению.

const reason = 'Типография закрыта';
const text = 'Позвонить в типографию';

let stand: AppTaskUcStand;
beforeEach(() => {
  stand = new AppTaskUcStand();
});

const act = async (
  uc: string,
  input: object,
  by: Caller<Identified> = as(VERA),
  app: string | undefined = SCHOOL,
) =>
  createProjectsModule(stand.deps).dispatch(
    { uc, input } as never,
    by,
    fromApp(app),
  );
const own = { app: SCHOOL, taskId: TASK, polisId: POLIS };

describe('поручение', () => {
  it('createTask — каждому названному, кроме поставившего', async () => {
    const personIds = [VERA, OLEG, GULNARA];
    const input = { taskId: TASK, polisId: POLIS, text, personIds };
    expectOk(await act('createTask', input));
    expect(stand.told()).toEqual(
      [OLEG, GULNARA].map((personId) => ({ kind: 'opened', ...own, personId })),
    );
  });

  it('assignTask — новому; takeTask — никому', async () => {
    stand.seedTask({ personIds: [OLEG, MARAT] });
    expectOk(await act('takeTask', { taskId: TASK }, as(OLEG)));
    expect(stand.told()).toEqual([]);
    const input = { taskId: TASK, assigneeId: GULNARA, reason };
    expectOk(await act('assignTask', input));
    expect(stand.told()).toEqual([
      { kind: 'opened', ...own, personId: GULNARA },
    ]);
  });

  it('declineTask: один из списка — отказ автору, последний — задача закрыта', async () => {
    stand.seedTask({ personIds: [OLEG, MARAT] });
    const input = { taskId: TASK, reason };
    expectOk(await act('declineTask', input, as(OLEG)));
    expect(stand.told()).toEqual([
      { kind: 'refused', ...own, personId: OLEG, authorId: VERA },
    ]);
    expectOk(await act('declineTask', input, as(MARAT)));
    expect(stand.told()).toEqual([
      { kind: 'settled', ...own, outcome: 'declined', authorId: VERA },
    ]);
  });

  const ENDS = [
    ['completeTask', 'done', {}, OLEG],
    ['cancelTask', 'cancelled', { reason }, VERA],
    [
      ...(['turnIntoGoal', 'became'] as const),
      { result: 'Тираж напечатан', managerId: VERA },
      MARAT,
    ],
  ] as const;
  it.each(ENDS)(
    '%s — %s; хозяина нет — вести нет',
    async (uc, outcome, more, by) => {
      stand.seedTask();
      const input = { taskId: TASK, ...more };
      expectOk(await act(uc, input, as(by)));
      expect(stand.told()).toEqual([
        { kind: 'settled', ...own, outcome, authorId: VERA },
      ]);

      stand.owners = {};
      stand.seedTask({ text: 'Другая' });
      expectOk(await act(uc, input, as(by)));
      expect(stand.told()).toEqual([]);
    },
  );

  it('отказ — без вестей', async () => {
    stand.seedTask();
    const input = { taskId: TASK };
    expectErr(await act('completeTask', input, as(GULNARA)), 'ACCESS_DENIED');
    expect(stand.told()).toEqual([]);
  });
});

describe('задача приложения', () => {
  const said = { kind: KIND, ...request };
  const marks = { key: request.key, refs: request.refs };
  const open = async (more: object = {}) => {
    const res = await act('openAppTask', { ...said, ...more }, ALONE);
    return expectOk(res) as { taskId: string; openedFor: string[] };
  };
  const close = (more: object = {}) =>
    act(
      'closeAppTask',
      { kind: KIND, key: request.key, outcome: 'done', ...more },
      ALONE,
    );
  const sync = async (items: readonly object[], more: object = {}) =>
    expectOk(await act('syncAppTasks', { kind: KIND, items, ...more }, ALONE));
  /** Кому и о какой задаче: id вести от задачи к задаче разный. */
  const openedFor = () =>
    stand
      .told()
      .map((one) => one as Record<string, unknown>)
      .map(({ key, personId, outcome }) => [key, personId ?? outcome]);

  it('openAppTask — каждому, повтор молчит; добавленному — ему одному', async () => {
    const { taskId } = await open();
    // Вид задачи занял имя `kind`: вид вести проверен по имени события.
    expect(stand.ctx.published.slice(1)).toMatchObject(
      [VERA, OLEG].map((personId) => ({
        name: 'projects.task.opened',
        payload: { ...own, taskId, personId, kind: KIND, ...marks },
      })),
    );
    openedFor();
    await open();
    expect(openedFor()).toEqual([]);
    await open({ personIds: [VERA, OLEG, MARAT] });
    expect(openedFor()).toEqual([[request.key, MARAT]]);
  });

  it('quiet: задача и openedFor прежние, вестей нет; потом громко — этим же молчок, новому весть', async () => {
    const { openedFor: named, taskId } = await open({ quiet: true });
    expect(named).toEqual([VERA, OLEG]);
    expect(openedFor()).toEqual([]);
    const row = stand.tasks.restoredOrThrow(taskId).snapshot();
    expect(JSON.stringify(row)).not.toContain('quiet');
    await open();
    await sync([request]);
    expect(openedFor()).toEqual([]);
    await open({ personIds: [VERA, OLEG, MARAT] });
    expect(openedFor()).toEqual([[request.key, MARAT]]);
  });

  it('quiet: true или не назван: иное — INPUT_VALIDATION', async () => {
    for (const quiet of ['да', 1]) {
      const res = await act('openAppTask', { ...said, quiet }, ALONE);
      expectErr(res, 'INPUT_VALIDATION');
    }
  });

  it('сверка: впервые открытое и добавленным — весть, закрытое — тоже; повтор молчит', async () => {
    stand.seedApp({ uuid: testUuid('gone'), key: 'gone' });
    stand.seedApp({ uuid: testUuid('same'), key: 'same', personIds: [VERA] });
    const items = [
      { ...request, key: 'same' },
      { ...request, key: 'new' },
    ];
    await sync(items);
    expect(openedFor()).toEqual([
      ['same', OLEG],
      ['new', VERA],
      ['new', OLEG],
      ['gone', 'cancelled'],
    ]);
    await sync(items);
    expect(openedFor()).toEqual([]);
  });

  it('сверка с quiet — один на весь вызов: открытых вестей нет, закрытая есть', async () => {
    stand.seedApp({ uuid: testUuid('gone'), key: 'gone' });
    const items = [
      { ...request, key: 'one' },
      { ...request, key: 'two' },
    ];
    await sync(items, { quiet: true });
    expect(openedFor()).toEqual([['gone', 'cancelled']]);
    await sync(items);
    expect(openedFor()).toEqual([]);
    const res = await act(
      'syncAppTasks',
      { kind: KIND, items: [{ ...request, quiet: true }] },
      ALONE,
    );
    expectErr(res, 'INPUT_VALIDATION');
  });

  it('закрыли и открыли с тем же ключом — новая задача, вести снова', async () => {
    const first = await open();
    openedFor();
    expectOk(await close());
    expect(openedFor()).toEqual([[request.key, 'done']]);
    const second = await open();
    expect(second.taskId).not.toBe(first.taskId);
    expect(openedFor()).toEqual([
      [request.key, VERA],
      [request.key, OLEG],
    ]);
  });

  it('полис перешёл другому приложению — весть о закрытии всё равно открывшему', async () => {
    stand.seedApp();
    stand.owners = { [POLIS]: DEV, [OTHER_POLIS]: DEV };
    expectOk(await close());
    expect(stand.told()).toMatchObject([{ app: SCHOOL, outcome: 'done' }]);
  });

  it('отказ и закрытие незнакомого ключа — без вестей', async () => {
    const denied = await act('openAppTask', said, ALONE, DEV);
    expectErr(denied, 'ACCESS_DENIED');
    expect(expectOk(await close())).toEqual({ closed: false });
    expect(stand.told()).toEqual([]);
  });
});
