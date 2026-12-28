import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { GoalTree } from './goal-tree';
import { goalOf, submit, threeLevels } from './goal-tree.fixture';
import { ProjectAr } from './project.ar';
import { LEADER, T1, TEAM, VERA } from './project.ar.fixture';
import { ProjectRules } from './project.rules';

const {
  goalNested,
  insideClosed,
  nameFree,
  neighbourHere,
  onePlan,
  outerNotSubmitted,
  outerOpen,
} = ProjectRules.rules;

const stage = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };

describe('ProjectRules.goalNested', () => {
  it('вложенная — можно; верхняя, и закрытая, — PROJECT_NOT_NESTED', () => {
    const { top, middle } = threeLevels();
    expectOk(goalNested.check({ project: middle }));
    expectErr(goalNested.check({ project: top }), 'PROJECT_NOT_NESTED');
    expectOk(top.stop('так', LEADER, T1));
    expectErr(goalNested.check({ project: top }), 'PROJECT_NOT_NESTED');
  });
});

describe('ProjectRules: куда кладут', () => {
  it('открытая, и вложенная в работе, — можно', () => {
    const { top, middle } = threeLevels();
    expectOk(middle.startGoal(VERA, T1));
    for (const project of [top, middle]) {
      expectOk(outerOpen.check({ project }));
      expectOk(outerNotSubmitted.check({ project }));
    }
  });

  it('сдана — PROJECT_GOAL_WRONG_STATE; закрыта — PROJECT_CLOSED, хоть её и сдавали', () => {
    const { middle: project } = threeLevels();
    submit(project);
    expectOk(outerOpen.check({ project }));
    const busy = outerNotSubmitted.check({ project });
    const { payload } = expectErr(busy, 'PROJECT_GOAL_WRONG_STATE');
    expect(payload).toEqual({ step: 'submitted' });

    expectOk(project.stop('так', LEADER, T1));
    expectOk(outerNotSubmitted.check({ project }));
    const over = expectErr(outerOpen.check({ project }), 'PROJECT_CLOSED');
    expect(over.payload).toEqual({ state: 'stopped' });
  });
});

describe('ProjectRules.onePlan', () => {
  it('пусто — и стадию, и цель; к целям — ещё цель, стадию — нельзя', () => {
    const { top, deep, tree } = threeLevels();
    expectOk(onePlan.check({ project: deep, tree, adds: 'goal' }));
    expectOk(onePlan.check({ project: deep, tree, adds: 'stage' }));
    expectOk(onePlan.check({ project: top, tree, adds: 'goal' }));
    const res = onePlan.check({ project: top, tree, adds: 'stage' });
    const { payload } = expectErr(res, 'PROJECT_PLAN_BUSY');
    expect(payload).toEqual({ stages: 0, goals: 1 });
  });

  it('к стадиям — ещё стадию, цель — нельзя, пока их не уберут', () => {
    const project = goalOf('Касса');
    expectOk(project.addStage(stage, VERA, T1));
    const own = { project, tree: new GoalTree([project]) };
    expectOk(onePlan.check({ ...own, adds: 'stage' }));
    const res = onePlan.check({ ...own, adds: 'goal' });
    const { payload } = expectErr(res, 'PROJECT_PLAN_BUSY');
    expect(payload).toEqual({ stages: 1, goals: 0 });
    expectOk(project.removeStage({ stage: 1, reason: 'так' }, VERA, T1));
    expectOk(onePlan.check({ ...own, adds: 'goal' }));
  });

  it('цель остановили или у проекта уже свой полис — стадии не мешает', () => {
    const { top, middle, tree } = threeLevels();
    const { managerId: _, ...rest } = top.snapshot();
    const project = ProjectAr.restore({ ...rest, ownPolisId: TEAM });
    const own = new GoalTree([project, middle]);
    expectOk(onePlan.check({ project, tree: own, adds: 'stage' }));
    expectOk(middle.stop('так', LEADER, T1));
    expectOk(onePlan.check({ project: top, tree, adds: 'stage' }));
  });
});

describe('ProjectRules.neighbourHere', () => {
  it('соседняя, и закрытая, — можно; не названа — тоже', () => {
    const { top: project, middle, tree } = threeLevels();
    expectOk(middle.stop('так', LEADER, T1));
    expectOk(neighbourHere.check({ project, tree }));
    expectOk(neighbourHere.check({ project, tree, before: middle.uuid }));
  });

  it('стоит глубже, верхняя или её нет — PROJECT_NOT_FOUND о ней', () => {
    const { top: project, deep, tree } = threeLevels();
    for (const before of [deep.uuid, project.uuid, testUuid('nowhere')]) {
      const res = neighbourHere.check({ project, tree, before });
      const { payload } = expectErr(res, 'PROJECT_NOT_FOUND');
      expect(payload).toEqual({ projectId: before });
    }
  });
});

describe('ProjectRules.nameFree среди вложенных', () => {
  const { top, middle, deep } = threeLevels();
  const others = [top, middle, deep];
  const check = (name: string, outerId?: string) =>
    nameFree.check({ name, outerId, others });

  it('имя держат только соседние', () => {
    expectOk(check('Каталог'));
    expectOk(check('Сайт', top.uuid));
    expectOk(check('Каталог', middle.uuid));
    expectErr(check('сайт'), 'PROJECT_NAME_TAKEN');
    expectErr(check('каталог', top.uuid), 'PROJECT_NAME_TAKEN');
  });

  it('и закрытая, и прежним именем', () => {
    const one = goalOf('Меню', top);
    expectOk(one.changeDetails({ name: 'Навигация' }, VERA, T1));
    expectOk(one.stop('так', LEADER, T1));
    for (const name of ['Меню', 'Навигация']) {
      const ctx = { name, outerId: top.uuid, others: [top, one] };
      expectErr(nameFree.check(ctx), 'PROJECT_NAME_TAKEN');
    }
  });
});

describe('ProjectRules.insideClosed: вложенные', () => {
  it('открытые прямо внутри держат цель и названы; закрытые и глубокие — нет', () => {
    const { top: project, middle, deep } = threeLevels();
    const ctx = { project, inside: [], tasks: [], within: [middle, deep] };
    const { payload } = expectErr(
      insideClosed.check(ctx),
      'PROJECT_INSIDE_OPEN',
    );
    const projects = [{ projectId: middle.uuid, name: 'Каталог' }];
    expect(payload).toEqual({ projects, polises: [], tasks: [] });
    expectOk(middle.stop('так', LEADER, T1));
    expectOk(insideClosed.check(ctx));
  });
});
