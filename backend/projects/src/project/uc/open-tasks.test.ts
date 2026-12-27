import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { createProjectsModule } from '../../projects.module';
import { TASK, TaskUcStand } from '../../task/uc/task-uc.fixture';
import {
  as,
  fromApp,
  MARAT,
  OLEG,
  POLIS,
  PROJECT,
  T0,
  TEAM,
  VERA,
} from './project-uc.fixture';

// Дело с открытыми задачами не закрыть, не передать и не отдать своему полису.
// Что именно считается открытым — в `project.rules.test.ts`.

const reason = 'Передумали';
const GOAL = { projectId: PROJECT, name: 'open-polis' };
const CLOSINGS = [
  ['completeProject', {}],
  ['stopProject', { reason }],
  ['cancelProject', { reason }],
] as const;
const ACTIONS = [
  ...CLOSINGS,
  ['giveOwnPolis', { ownPolisId: TEAM, reason }],
  ['transferProject', { polisId: TEAM, reason }],
] as const;

let stand: TaskUcStand;
beforeEach(() => {
  stand = new TaskUcStand();
  // Марат — организатор и компании, и команды: передаёт он.
  stand.team(VERA, 'project', POLIS, { organizers: [VERA, MARAT] });
});

const act = (uc: string, input: object) =>
  createProjectsModule(stand.deps).dispatch(
    { uc, input: { projectId: PROJECT, ...input } } as never,
    as(MARAT),
    fromApp(),
  );
const expectHeld = async (
  uc: string,
  input: object,
  tasks: { taskId: string; text: string; personIds: string[] }[],
) => {
  const { payload } = expectErr(await act(uc, input), 'PROJECT_INSIDE_OPEN');
  expect(payload).toEqual({ projects: [], polises: [], tasks });
  stand.expectNothingWritten();
};
const named = {
  ...{ taskId: TASK, text: 'Позвонить в типографию' },
  personIds: [OLEG],
};

describe.each(ACTIONS)('цель, %s', (uc, input) => {
  beforeEach(() => void stand.seed('accepted'));

  it('открытая задача — отказ с ней, ничего не записано; закрыли — можно', async () => {
    const task = stand.seedTask({ goal: GOAL });
    await expectHeld(uc, input, [named]);

    expectOk(task.complete(OLEG, T0));
    stand.tasks.seed(task.snapshot());
    expectOk(await act(uc, input));
    // Закрытая остаётся где была.
    const left = stand.tasks.restoredOrThrow(TASK);
    expect([left.polisId, left.goalId]).toEqual([POLIS, PROJECT]);
  });

  it('ждущая, которую никто не взял, держит так же', async () => {
    const task = stand.seedTask({ goal: GOAL, personIds: [OLEG, VERA] });
    await expectHeld(uc, input, [{ ...named, personIds: [OLEG, VERA] }]);

    expectOk(task.decline(reason, OLEG, T0));
    stand.tasks.seed(task.snapshot());
    await expectHeld(uc, input, [{ ...named, personIds: [VERA] }]);
    expectOk(task.decline(reason, VERA, T0));
    stand.tasks.seed(task.snapshot());
    expectOk(await act(uc, input));
  });

  it('задачу убрали в «Текущие» — можно', async () => {
    const task = stand.seedTask({ goal: GOAL });
    expectOk(task.move({ goal: null, was: GOAL }, VERA, T0));
    stand.tasks.seed(task.snapshot());
    expectOk(await act(uc, input));
  });
});

describe.each(CLOSINGS)('проект, %s', (uc, input) => {
  it('открытая задача его полиса держит, задача полиса, где он стоит, — нет', async () => {
    stand.seed('accepted', { ownPolisId: TEAM });
    stand.seedTask({ uuid: testUuid('near') });
    const task = stand.seedTask({ polisId: TEAM });
    await expectHeld(uc, input, [named]);

    expectOk(task.cancel(reason, VERA, T0));
    stand.tasks.seed(task.snapshot());
    expectOk(await act(uc, input));
  });
});

describe.each(CLOSINGS)('проект с целью в «Текущих», %s', (uc, input) => {
  it('открытая цель держит и названа, закрытая — нет', async () => {
    stand.seed('accepted', { ownPolisId: TEAM });
    const goal = { polisId: TEAM, current: true, name: 'Печать' } as const;
    const { uuid: projectId } = stand.seedOther(goal);
    const { payload } = expectErr(await act(uc, input), 'PROJECT_INSIDE_OPEN');
    const projects = [{ projectId, name: goal.name }];
    expect(payload).toEqual({ projects, polises: [], tasks: [] });
    stand.expectNothingWritten();

    stand.seedOther(goal, (p) => p.stop(reason, VERA, T0));
    expectOk(await act(uc, input));
  });
});

describe('порядок отказов', () => {
  it('стадия не принята и задача открыта — сначала о задаче', async () => {
    stand.seed('submitted');
    stand.seedTask({ goal: GOAL });
    await expectHeld('completeProject', {}, [named]);
  });

  it('повтор передачи, а в цели на новом месте уже новая задача, — «ничего не изменилось»', async () => {
    stand.seed();
    const transfer = () => act('transferProject', { polisId: TEAM, reason });
    expectOk(await transfer());
    stand.seedTask({ polisId: TEAM, goal: GOAL });
    expectErr(await transfer(), 'PROJECT_NOTHING_CHANGED');
    expect(stand.recorded()).toHaveLength(1);
  });

  it('повтор «дать свой полис», а в нём уже задача, — «уже проект»', async () => {
    stand.seed();
    const give = () => act('giveOwnPolis', { ownPolisId: TEAM, reason });
    expectOk(await give());
    stand.seedTask({ polisId: TEAM });
    expectErr(await give(), 'PROJECT_HAS_OWN_POLIS');
  });

  it('передача и свой полис: прежние отказы раньше задач', async () => {
    stand.seed();
    stand.seedTask({ goal: GOAL });
    const busy = { uuid: testUuid('busy'), ownPolisId: TEAM };
    stand.seedOther({ ...busy, name: 'Другой' });
    stand.seedOther({ polisId: TEAM, name: GOAL.name });
    const give = await act('giveOwnPolis', { ownPolisId: TEAM, reason });
    expectErr(give, 'PROJECT_OWN_POLIS_BUSY');
    const moved = await act('transferProject', { polisId: TEAM, reason });
    expectErr(moved, 'PROJECT_NAME_TAKEN');
    stand.expectNothingWritten();
  });

  it.each(ACTIONS)(
    'цель закрыта, задача осталась, %s — PROJECT_CLOSED',
    async (uc, input) => {
      stand.seed();
      stand.given((p) => p.stop(reason, VERA, T0));
      stand.seedTask({ goal: GOAL });
      expectErr(await act(uc, input), 'PROJECT_CLOSED');
    },
  );
});
