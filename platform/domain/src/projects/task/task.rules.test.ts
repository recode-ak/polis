import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { Company, PolisPeople } from '../project/company';
import { ProjectAr } from '../project/project.ar';
import type { InsideGoal } from '../project/project.ar.types';
import { TaskAr } from './task.ar';
import { TaskRules } from './task.rules';

const [VERA, OLEG] = [testUuid('vera'), testUuid('oleg')];
const [POLIS, TEAM] = [testUuid('polis'), testUuid('team')];
const { assigneeIsHere, goalIsHere, goalNotProject, goalOpen, idFree } =
  TaskRules.rules;
const { canGrow, goalNotSubmitted, notInGoal } = TaskRules.rules;

/** Дело в u7-dev; `ownPolisId` — со своим полисом. */
const project = (more: { ownPolisId?: string; inside?: InsideGoal } = {}) =>
  expectOk(
    ProjectAr.create(
      {
        ...{ uuid: testUuid('goal'), polisId: POLIS, name: 'Сайт' },
        ...{ result: 'Работает', managerId: VERA, ...more },
      },
      VERA,
      0,
    ),
  );

describe('TaskRules.idFree', () => {
  const taskId = testUuid('task');
  const same = expectOk(
    TaskAr.create(
      { uuid: taskId, polisId: POLIS, text: 'Позвонить', assigneeId: VERA },
      VERA,
      0,
    ),
  );

  it('id не назван или по нему пусто — можно', () => {
    const none = { taskId: undefined, same: undefined };
    expectOk(idFree.check({ ...none, recorded: false }));
    expectOk(idFree.check({ ...none, recorded: true }));
    expectOk(idFree.check({ taskId, same: undefined, recorded: false }));
  });

  it('по id есть задача или одна история — TASK_ID_TAKEN', () => {
    for (const taken of [
      { same, recorded: false },
      { same: undefined, recorded: true },
    ]) {
      const res = idFree.check({ taskId, ...taken });
      expect(expectErr(res, 'TASK_ID_TAKEN').payload).toEqual({ taskId });
    }
  });
});

describe('TaskRules.assigneeIsHere', () => {
  it('член — можно, посторонний — TASK_PERSON_NOT_HERE', () => {
    const vera = { person: { personId: VERA }, since: 0, voice: false };
    const people = new PolisPeople(new Company({ members: [vera] }), []);
    expectOk(assigneeIsHere.check({ named: [VERA], people }));
    const res = assigneeIsHere.check({ named: [OLEG], people });
    const { payload } = expectErr(res, 'TASK_PERSON_NOT_HERE');
    expect(payload).toEqual({ personId: OLEG });
  });

  it('в списке — первый, кого нет; никого не названо — молчит', () => {
    const vera = { person: { personId: VERA }, since: 0, voice: false };
    const people = new PolisPeople(new Company({ members: [vera] }), []);
    const named = [VERA, OLEG, testUuid('stranger')];
    const res = assigneeIsHere.check({ named, people });
    const { payload } = expectErr(res, 'TASK_PERSON_NOT_HERE');
    expect(payload).toEqual({ personId: OLEG });
    expectOk(assigneeIsHere.check({ named: [], people }));
  });
});

describe('TaskRules: цель как место', () => {
  it('цель не названа — «Текущие»: молчат все, и в закрытом', () => {
    const ctx = { polisId: POLIS, goal: undefined };
    for (const rule of [goalNotProject, goalIsHere, goalOpen]) {
      expectOk(rule.check(ctx));
    }
  });

  it('открытая цель этого полиса, и со стадиями, — можно', () => {
    const goal = project();
    const stage = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };
    expectOk(goal.addStage(stage, VERA, 1));
    for (const rule of [goalNotProject, goalIsHere, goalOpen]) {
      expectOk(rule.check({ polisId: POLIS, goal }));
    }
  });

  it('проект со своим полисом, и закрытый, — PROJECT_HAS_OWN_POLIS', () => {
    const [open, closed] = [
      project({ ownPolisId: TEAM }),
      project({ ownPolisId: TEAM }),
    ];
    expectOk(closed.stop('так', VERA, 1));
    for (const goal of [open, closed]) {
      const res = goalNotProject.check({ goal });
      const { payload } = expectErr(res, 'PROJECT_HAS_OWN_POLIS');
      expect(payload).toEqual({ ownPolisId: TEAM });
    }
  });

  it('В13: сданная вложенная — PROJECT_GOAL_WRONG_STATE; вернули — можно', () => {
    const inside = {
      ...{ goal: { projectId: testUuid('outer'), name: 'Портал' }, order: 1 },
    };
    const goal = project({ inside });
    expectOk(goalNotSubmitted.check({ goal }));
    expectOk(goal.startGoal(VERA, 1));
    expectOk(goal.submitGoal({ ready: 'Макет', where: 'figma' }, VERA, 1));
    const res = goalNotSubmitted.check({ goal });
    const { payload } = expectErr(res, 'PROJECT_GOAL_WRONG_STATE');
    expect(payload).toEqual({ step: 'submitted' });
    const back = { words: 'Нет цен', basis: 'own' } as const;
    expectOk(goal.returnGoal(back, {}, VERA, 1));
    expectOk(goalNotSubmitted.check({ goal }));
    expectOk(goalNotSubmitted.check({ goal: undefined }));
  });

  it('цель другого полиса — TASK_GOAL_ELSEWHERE: где она стоит', () => {
    const res = goalIsHere.check({ polisId: TEAM, goal: project() });
    const { payload } = expectErr(res, 'TASK_GOAL_ELSEWHERE');
    expect(payload).toEqual({ polisId: POLIS });
  });

  it('цель закрыта — PROJECT_CLOSED: чем кончилась', () => {
    const [done, cancelled] = [project(), project()];
    expectOk(done.complete(VERA, 1, 'да'));
    expectOk(cancelled.cancel('так', VERA, 1));
    for (const [goal, said] of [
      [done, { state: 'completed' }],
      [cancelled, { state: 'stopped', cancelled: true }],
    ] as const) {
      const { payload } = expectErr(goalOpen.check({ goal }), 'PROJECT_CLOSED');
      expect(payload as object).toEqual(said);
    }
  });

  it('порядок правил: свой полис, место, закрыта', () => {
    expect(Object.keys(TaskRules.rules)).toEqual([
      ...['idFree', 'goalNotProject', 'goalIsHere', 'goalOpen'],
      ...['goalNotSubmitted', 'assigneeIsHere', 'canGrow', 'notInGoal'],
    ]);
  });
});

describe('TaskRules: из задачи — цель', () => {
  const goal = { projectId: testUuid('goal'), name: 'Сайт' };
  const input = { uuid: testUuid('task'), polisId: POLIS, text: 'Позвонить' };
  const task = (more = {}) =>
    expectOk(TaskAr.create({ ...input, assigneeId: VERA, ...more }, VERA, 0));

  it('открыта, и ждущая, — можно', () => {
    const waiting = { assigneeId: undefined, personIds: [OLEG] };
    for (const more of [{}, waiting]) {
      expectOk(canGrow.check({ task: task(more), grown: undefined }));
    }
  });

  it('стала целью, а цели нет — можно: её заводят; цель есть, и закрытая, — TASK_CLOSED с её id', () => {
    const became = task();
    expectOk(became.become(goal.projectId, VERA, 1));
    expectOk(canGrow.check({ task: became, grown: undefined }));
    const [open, closed] = [project(), project()];
    expectOk(closed.stop('так', VERA, 1));
    for (const grown of [open, closed]) {
      const res = canGrow.check({ task: became, grown });
      const { payload } = expectErr(res, 'TASK_CLOSED');
      const { projectId } = goal;
      expect(payload).toEqual({ state: 'became', projectId });
    }
  });

  it('закрыта иначе — TASK_CLOSED без id', () => {
    const done = task();
    expectOk(done.complete(VERA, 1));
    const res = canGrow.check({ task: done, grown: undefined });
    const { payload } = expectErr(res, 'TASK_CLOSED');
    expect(payload).toEqual({ state: 'done' });
  });

  it('лежит в цели — TASK_INSIDE_GOAL с ней; в «Текущих» — можно', () => {
    expectOk(notInGoal.check({ task: task() }));
    const res = notInGoal.check({ task: task({ goal }) });
    const { payload } = expectErr(res, 'TASK_INSIDE_GOAL');
    expect(payload).toEqual({ goalId: goal.projectId });
  });
});
