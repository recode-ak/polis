import { beforeEach, describe, expect, it } from 'bun:test';
import { ListPolisesUcDef } from '@polis/domain/polis/contract';
import { GuestCaller } from 'dmg-core';
import { expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import {
  ALIEN,
  LEADER,
  OLEG,
  POLIS,
  PROJECT,
  T0,
  T1,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { ListPersonTasksUc } from './list-person-tasks.uc';
import { OTHER_POLIS, TASK, TaskUcStand } from './task-uc.fixture';

let stand: TaskUcStand;
let uc: ListPersonTasksUc;
beforeEach(() => {
  stand = new TaskUcStand();
  uc = new ListPersonTasksUc(stand.deps, stand.module);
});

const list = async (personId = OLEG) =>
  expectOk(await uc.handle({ personId }, new GuestCaller(), TEST_TRACE));

const OLDER = testUuid('older-task');

/** Две открытые задачи Олега в разных полисах: поздняя записана первой. */
const seedTwo = () => {
  stand.seedTask({ at: T1 });
  const older = { uuid: OLDER, polisId: OTHER_POLIS, due: '2027-01-15' };
  stand.seedTask({ ...older, text: 'Старая', authorId: LEADER });
};

describe('ListPersonTasksUc', () => {
  it('открытые задачи по всем полисам, давние первыми; полисы спросили один раз', async () => {
    seedTwo();
    expect(await list()).toEqual([
      {
        ...{ taskId: OLDER, text: 'Старая', due: '2027-01-15' },
        polis: { polisId: OTHER_POLIS, name: 'gis-expert' },
        author: { personId: LEADER, name: 'Нурболат' },
        ...{ state: 'active', since: T0 },
      },
      {
        ...{ taskId: TASK, text: 'Позвонить в типографию' },
        polis: { polisId: POLIS, name: 'u7-dev' },
        author: { personId: VERA, name: 'Вера' },
        ...{ state: 'active', since: T1 },
      },
    ]);
    expect(stand.polis.received.map(({ def }) => def.name)).toEqual([
      ListPolisesUcDef.name,
    ]);
  });

  it('у задачи в цели — цель с нынешним именем, у соседней её нет', async () => {
    seedTwo();
    stand.seed();
    const goal = { projectId: PROJECT, name: 'open-polis' };
    stand.seedTask({ at: T1, goal: { ...goal, name: 'Прежнее' } });
    expect((await list()).map(({ goal }) => goal)).toEqual([undefined, goal]);
  });

  it('ждущая, где он в силе, — вместе со своей; отличает state', async () => {
    const personIds = [OLEG, VERA];
    stand.seedTask({ at: T1 });
    stand.seedTask({ uuid: OLDER, personIds });
    expect((await list()).map(({ taskId, state }) => [taskId, state])).toEqual([
      [OLDER, 'waiting'],
      [TASK, 'active'],
    ]);
    expect((await list(VERA)).map(({ taskId }) => taskId)).toEqual([OLDER]);
  });

  it('взял сам — его, давняя — первая; взял другой или отказался — её нет', async () => {
    const personIds = [OLEG, VERA];
    stand.seedTask({ at: T0 + 1 });
    const older = { uuid: OLDER, personIds };
    stand.seedTask(older, (task) => task.take(OLEG, T1));
    const mine = [OLDER, TASK];
    expect((await list()).map(({ taskId }) => taskId)).toEqual(mine);
    expect(await list(VERA)).toEqual([]);

    stand.seedTask(older, (task) => task.decline('Нет', OLEG, T1));
    expect((await list()).map(({ taskId }) => taskId)).toEqual([TASK]);
    expect(await list(VERA)).toMatchObject([{ state: 'waiting' }]);
  });

  it('закрытых и чужих нет; незнакомый человек — пусто', async () => {
    stand.seedTask({}, (task) => task.complete(OLEG, T1));
    // Олег поставил, но делает не он.
    stand.seedTask({ uuid: OLDER, authorId: OLEG, assigneeId: VERA });
    expect(await list()).toEqual([]);
    expect(await list(ALIEN)).toEqual([]);
  });

  it('сервис людей молчит — ответ без имён', async () => {
    seedTwo();
    stand.silence();
    const authors = (await list()).map(({ author }) => author);
    expect(authors).toEqual([{ personId: LEADER }, { personId: VERA }]);
  });
});
