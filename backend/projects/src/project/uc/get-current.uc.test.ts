import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { GuestCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { ListTasksUc } from '../../task/uc/list-tasks.uc';
import { OTHER_POLIS, TaskUcStand } from '../../task/uc/task-uc.fixture';
import { GetCurrentUc } from './get-current.uc';
import { ListProjectsUc } from './list-projects.uc';
import {
  GULNARA,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  PROJECT,
  T0,
  VERA,
} from './project-uc.fixture';

const [LATE, CLOSED, FAR] = ['late', 'closed', 'far'].map((name) =>
  testUuid(name),
) as [string, string, string];
const [FIRST, SECOND, INSIDE] = ['first', 'second', 'inside'].map((name) =>
  testUuid(name),
) as [string, string, string];

let stand: TaskUcStand;
let uc: GetCurrentUc;
beforeEach(() => {
  stand = new TaskUcStand();
  uc = new GetCurrentUc(stand.deps, stand.module);
  // Поздние записаны первыми: порядок — по дню заведения.
  const at = T0 + 5;
  stand.seedOther({ uuid: LATE, name: 'Поздняя', current: true, at });
  stand.seedTask({ uuid: SECOND, at: T0 + 2, personIds: [OLEG, GULNARA] });
  // Переместили только что, а заведена раньше: место в порядке — прежнее.
  stand.seed('started');
  stand.given((p) => p.move(true, LEADER, T0 + 9));
  stand.seedTask({ uuid: FIRST, at: T0 + 1, due: '2027-01-15' });
});

const guest = new GuestCaller();
const ask = () => uc.handle({ polisId: POLIS }, guest, TEST_TRACE);
const current = async () => expectOk(await ask());
const ids = async () => {
  const { goals, tasks } = await current();
  return [
    goals.map(({ projectId }) => projectId),
    tasks.map(({ taskId }) => taskId),
  ];
};
const ALL = [
  [PROJECT, LATE],
  [FIRST, SECOND],
];

describe('GetCurrentUc', () => {
  it('гость видит цели и задачи, давние первыми, — такими же, как в списках', async () => {
    const { goals, tasks } = await current();
    expect(await ids()).toEqual(ALL);
    expect(goals[0]).toMatchObject({
      ...{ name: 'open-polis', current: true, state: 'open' },
      ...{ manager: { personId: VERA, name: 'Вера' }, managerLeft: false },
      nextDue: undefined,
    });
    const projects = new ListProjectsUc(stand.deps, stand.module);
    const input = { polisId: POLIS };
    const listed = await projects.handle(input, guest, TEST_TRACE);
    expect(goals).toEqual(expectOk(listed));
    const all = new ListTasksUc(stand.deps, stand.module);
    const found = await all.handle(input, guest, TEST_TRACE);
    expect(tasks).toEqual(expectOk(found));
  });

  it('цель в «Делах», закрытое, задача в цели и другой полис — не здесь', async () => {
    stand.seedOther({ uuid: testUuid('dela'), name: 'Дело' });
    stand.seedOther({ uuid: CLOSED, name: 'Была', current: true }, (p) =>
      p.stop('так', LEADER, T0),
    );
    stand.seedOther({ uuid: FAR, polisId: OTHER_POLIS, current: true });
    const goal = { projectId: PROJECT, name: 'open-polis' };
    stand.seedTask({ uuid: INSIDE, goal });
    stand.seedTask({ uuid: CLOSED }, (task) => task.complete(OLEG, T0));
    stand.seedTask({ uuid: FAR, polisId: OTHER_POLIS });
    expect(await ids()).toEqual(ALL);
  });

  it('исполнитель вышел — vacant; из списка есть кому взять — нет', async () => {
    stand.members(LEADER, VERA, MARAT);
    const { goals, tasks } = await current();
    expect(tasks.map(({ vacant }) => vacant)).toEqual([true, false]);
    // Вторую цель ведёт Олег.
    expect(goals.map(({ managerLeft }) => managerLeft)).toEqual([false, true]);
  });

  it('ничего нет и полис закрыт — пустые списки, хоть открытое и осталось', async () => {
    stand.closePolis();
    expect(await current()).toEqual({ goals: [], tasks: [] });

    stand = new TaskUcStand();
    uc = new GetCurrentUc(stand.deps, stand.module);
    expect(await current()).toEqual({ goals: [], tasks: [] });
  });

  it('полиса нет — POLIS_NOT_FOUND', async () => {
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await ask(), 'POLIS_NOT_FOUND');
  });

  it('сервис людей молчит — ответ без имён', async () => {
    stand.silence();
    const { goals, tasks } = await current();
    expect(goals[0]?.manager).toEqual({ personId: VERA });
    expect(tasks[0]?.author).toEqual({ personId: VERA });
  });
});
