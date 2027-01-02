import { beforeEach, describe, expect, it, spyOn } from 'bun:test';
import type { TaskAr } from '@polis/domain/projects';
import { type Caller, type Identified, SystemCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import {
  as,
  LEADER,
  OLEG,
  POLIS,
  PROJECT,
  T0,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { AppTaskUcStand } from './app-task-uc.fixture';
import { ListDealTasksUc } from './list-deal-tasks.uc';
import { OTHER_POLIS } from './task-uc.fixture';

const SITE = { projectId: PROJECT, name: 'Сайт' };
const [FIRST, SECOND] = [testUuid('first-task'), testUuid('second-task')];
const system = new SystemCaller<Identified>({
  ...{ module: 'reports', kind: 'job', name: 'collectDaySummaries' },
});

let stand: AppTaskUcStand;
beforeEach(() => {
  stand = new AppTaskUcStand();
});
const ask = (input: object, caller: Caller<Identified> = system) =>
  new ListDealTasksUc(stand.deps, stand.module).handle(
    input as never,
    caller,
    TEST_TRACE,
  );
const list = async (input: object) => expectOk(await ask(input));
const ids = async (input: object) =>
  (await list(input)).map(({ taskId }) => taskId).toSorted();
const done = (at: number) => (task: TaskAr) => task.complete(LEADER, at);

describe('ListDealTasksUc', () => {
  it('открытая: текст, цель, исполнитель и когда завели', async () => {
    stand.seedTask({ uuid: FIRST, goal: SITE });
    expect(await list({ goalIds: [PROJECT] })).toEqual([
      {
        ...{ taskId: FIRST, text: 'Позвонить в типографию', polisId: POLIS },
        ...{ goalId: PROJECT, state: 'active', assigneeId: OLEG },
        since: { at: T0 },
      },
    ]);
  });

  it('закрытая: кто и когда, а исполнитель — отдельно', async () => {
    stand.seedTask({ uuid: FIRST, goal: SITE }, done(T0 + 1));
    expect(await list({ goalIds: [PROJECT] })).toMatchObject([
      { state: 'done', assigneeId: OLEG, closed: { at: T0 + 1, by: LEADER } },
    ]);
  });

  it('отменённая тоже в ответе, своим состоянием: считать ли её, решает спросивший', async () => {
    stand.seedTask({ uuid: FIRST, goal: SITE }, (task) =>
      task.cancel('передумали', VERA, T0 + 1),
    );
    const [task] = await list({ goalIds: [PROJECT] });
    expect(task?.state).toBe('cancelled');
  });

  it('ведёт агент — с признаком, и у закрытой; людей нет', async () => {
    const personIds: string[] = [];
    stand.seedTask({ uuid: FIRST, goal: SITE, personIds });
    stand.seedTask({ uuid: SECOND, goal: SITE, personIds }, done(T0 + 1));
    const tasks = await list({ goalIds: [PROJECT] });
    expect(tasks.map(({ agent }) => agent)).toEqual([true, true]);
    for (const task of tasks) expect(task).not.toHaveProperty('assigneeId');
  });

  it('ждёт людей из списка — не агент', async () => {
    stand.seedTask({ uuid: FIRST, personIds: [OLEG, VERA] });
    const [task] = await list({ polisIds: [POLIS] });
    expect(task?.state).toBe('waiting');
    expect(task).not.toHaveProperty('agent');
  });

  it('задача приложения — тоже задача; закрыло её приложение, человека нет', async () => {
    stand.seedApp({ uuid: FIRST });
    stand.seedApp({ uuid: SECOND }, (task) => task.close('done', T0 + 1));
    const tasks = await list({ polisIds: [POLIS] });
    const byId = new Map(tasks.map((task) => [task.taskId, task]));
    expect(byId.get(FIRST)?.state).toBe('open');
    expect(byId.get(SECOND)?.closed).toStrictEqual({ at: T0 + 1 });
  });

  it('полис — только его «Текущие»: задачи целей спрашивают по цели', async () => {
    stand.seedTask({ uuid: FIRST });
    stand.seedTask({ uuid: SECOND, goal: SITE });
    expect(await ids({ polisIds: [POLIS] })).toEqual([FIRST]);
  });

  it('цель переехала: закрытая за прежним полисом находится по цели', async () => {
    const away = { polisId: OTHER_POLIS, goal: SITE };
    stand.seedTask({ uuid: FIRST, ...away }, done(T0 + 1));
    stand.seedTask({ uuid: SECOND, goal: SITE });
    expect(await ids({ goalIds: [PROJECT] })).toEqual(
      [FIRST, SECOND].toSorted(),
    );
  });

  it('десятки целей и полисы вместе — по одному чтению того и другого', async () => {
    const goalIds = Array.from({ length: 40 }, (_, i) => testUuid(`goal-${i}`));
    goalIds.forEach((projectId, i) => {
      const goal = { projectId, name: `Цель ${i}` };
      stand.seedTask({ uuid: testUuid(`task-${i}`), goal });
    });
    stand.seedTask({ uuid: FIRST });
    const byGoals = spyOn(stand.tasks, 'findByGoals');
    const byPolises = spyOn(stand.tasks, 'findByPolises');
    expect(await ids({ goalIds, polisIds: [POLIS] })).toHaveLength(41);
    expect(byGoals).toHaveBeenCalledTimes(1);
    expect(byPolises).toHaveBeenCalledTimes(1);
  });

  it('перенесённое прошлое: рядом с мигом записи — его день', async () => {
    const happened = { day: '2025-05-14', imported: true } as const;
    const row = stand.seedTask({ uuid: FIRST }, done(T0 + 1)).snapshot();
    const closed = row.closed && { ...row.closed, happened };
    stand.tasks.seed({ ...row, happened, closed });
    const [task] = await list({ polisIds: [POLIS] });
    expect(task?.since).toEqual({ at: T0, happened });
    expect(task?.closed).toEqual({ at: T0 + 1, by: LEADER, happened });
  });

  it('незнакомых просто нет; не названо ничего или спросил человек — отказ', async () => {
    const no = [testUuid('no')];
    expect(await list({ goalIds: no, polisIds: no })).toEqual([]);
    expectErr(await ask({}), 'INPUT_VALIDATION');
    expectErr(await ask({ polisIds: [POLIS] }, as(LEADER)), 'UNAUTHORIZED');
  });
});
