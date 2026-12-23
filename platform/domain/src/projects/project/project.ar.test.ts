import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { ProjectAr } from './project.ar';
import type { StageState } from './project.state';

const ID = testUuid('project');
const POLIS = testUuid('polis');
const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
const T0 = Date.UTC(2026, 11, 23);
const T1 = Date.UTC(2027, 0, 11);
const T2 = Date.UTC(2027, 0, 12);
const T3 = Date.UTC(2027, 1, 3);

const create = (extra: { customer?: string; due?: string } = {}) =>
  expectOk(
    ProjectAr.create(
      {
        uuid: ID,
        polisId: POLIS,
        name: 'open-polis',
        result: 'Любая компания живёт полисом',
        managerId: VERA,
        ...extra,
      },
      LEADER,
      T0,
    ),
  );

describe('ProjectAr.create', () => {
  it('проект с заказчиком и сроком: план пуст, хода не было, события нет', () => {
    const project = create({ customer: 'Мастерские', due: '2027-06-01' });

    expect(project.details()).toEqual({
      projectId: ID,
      polisId: POLIS,
      name: 'open-polis',
      result: 'Любая компания живёт полисом',
      since: T0,
      customer: 'Мастерские',
      managerId: VERA,
      due: '2027-06-01',
      progress: { accepted: 0, total: 0, submitted: 0, started: 0 },
      lastMoveAt: undefined,
      lastAcceptedAt: undefined,
      stages: [],
    });
    expect(project.pullEvents()).toEqual([]);
  });

  it('заказчик и срок не названы — их нет, а не пустая строка', () => {
    const { customer, due } = create().details();
    expect([customer, due]).toEqual([undefined, undefined]);
  });

  it('автор первой записи — кто завёл, а не ведущий', () => {
    const [first] = create().snapshot().records;
    expect(first).toMatchObject({ kind: 'created', no: 1, at: T0, by: LEADER });
  });
});

const stageInput = (name: string) => ({
  name,
  result: `готово: ${name}`,
  check: `открыть: ${name}`,
});

/** Проект со стадиями по порядку, каждая ещё впереди. */
const withStages = (names: string[], extra = {}) => {
  const project = create(extra);
  for (const name of names) {
    expectOk(project.addStage(stageInput(name), VERA, T0));
  }
  return project;
};

const order = (project: ProjectAr) =>
  project.details().stages.map(({ stage, name }) => [stage, name]);

/** Отказ ничего не оставил: ни записи, ни события. */
function expectUntouched(project: ProjectAr, records: number) {
  expect(project.snapshot().records).toHaveLength(records);
  expect(project.pullEvents()).toEqual([]);
}

describe('ProjectAr.addStage', () => {
  it('стадия впереди, со сроком или без; номер — в ответе и в записи', () => {
    const project = create();

    const input = { ...stageInput('Замысел'), due: '2027-03-01' };
    expect(expectOk(project.addStage(input, VERA, T1))).toBe(1);
    expect(expectOk(project.addStage(stageInput('Показ'), VERA, T1))).toBe(2);

    const { stages, progress } = project.details();
    expect(stages).toEqual([
      { stage: 1, state: 'next', ...input },
      { stage: 2, state: 'next', ...stageInput('Показ'), due: undefined },
    ]);
    expect(progress).toEqual({
      accepted: 0,
      total: 2,
      submitted: 0,
      started: 0,
    });
    expect(project.snapshot().records.at(-1)).toMatchObject({
      kind: 'stageAdded',
      no: 3,
      at: T1,
      by: VERA,
      stage: 2,
    });
    expect(project.pullEvents()).toEqual([]);
  });

  it('перед названной — встаёт на её место, номера прежних не сдвигаются', () => {
    const project = withStages(['Замысел', 'Показ']);

    const added = { ...stageInput('Проба'), before: 2 };
    expect(expectOk(project.addStage(added, VERA, T1))).toBe(3);

    expect(order(project)).toEqual([
      [1, 'Замысел'],
      [3, 'Проба'],
      [2, 'Показ'],
    ]);

    // Номера идут уже не подряд: место ищется по номеру, а не по порядку.
    const next = { ...stageInput('Макет'), before: 2 };
    expect(expectOk(project.addStage(next, VERA, T1))).toBe(4);

    expect(order(project)).toEqual([
      [1, 'Замысел'],
      [3, 'Проба'],
      [4, 'Макет'],
      [2, 'Показ'],
    ]);
  });

  it('названной нет — PROJECT_STAGE_NOT_FOUND', () => {
    const project = withStages(['Замысел']);

    const added = { ...stageInput('Проба'), before: 2 };
    const res = project.addStage(added, VERA, T1);

    expect(expectErr(res, 'PROJECT_STAGE_NOT_FOUND').payload).toEqual({
      stage: 2,
    });
    expectUntouched(project, 2);
  });
});

const submission = (stage: number) => ({
  stage,
  ready: 'Список проектов',
  where: 'https://polis.example/projects',
});

/** Проект, где у первой стадии названное состояние. */
const withFirst = (state: StageState, extra = {}) => {
  const project = withStages(['Замысел', 'Показ'], extra);
  if (state === 'next') return project;
  expectOk(project.startStage(1, VERA, T1));
  if (state === 'started') return project;
  expectOk(project.submitStage(submission(1), VERA, T2));
  if (state === 'submitted') return project;
  const accepted = { stage: 1, words: 'всё понятно' };
  expectOk(project.acceptStage(accepted, LEADER, T3));
  project.pullEvents();
  return project;
};

describe('ход стадии', () => {
  it('начата: идёт, это ход; записан автор и день', () => {
    const project = withFirst('started');

    const { stages, progress, lastMoveAt, lastAcceptedAt } = project.details();
    expect(stages.map(({ state }) => state)).toEqual(['started', 'next']);
    expect(progress).toEqual({
      accepted: 0,
      total: 2,
      submitted: 0,
      started: 1,
    });
    expect([lastMoveAt, lastAcceptedAt]).toEqual([T1, undefined]);
    expect(project.snapshot().records.at(-1)).toEqual({
      kind: 'stageStarted',
      no: 4,
      at: T1,
      by: VERA,
      stage: 1,
    });
  });

  it('сдана: видно кто, когда, что готово и где посмотреть', () => {
    const project = withFirst('submitted');

    const { stages, progress, lastMoveAt, lastAcceptedAt } = project.details();
    expect(stages[0]).toMatchObject({
      state: 'submitted',
      submission: {
        by: VERA,
        at: T2,
        ready: { text: 'Список проектов', at: T2 },
        where: { text: 'https://polis.example/projects', at: T2 },
      },
    });
    expect(progress).toEqual({
      accepted: 0,
      total: 2,
      submitted: 1,
      started: 0,
    });
    expect([lastMoveAt, lastAcceptedAt]).toEqual([T2, undefined]);
  });

  it('принята: видно кто, когда и какими словами; сдача остаётся на виду', () => {
    const project = withFirst('accepted');

    const { stages, progress, lastMoveAt, lastAcceptedAt } = project.details();
    expect(stages[0]).toMatchObject({
      state: 'accepted',
      submission: { by: VERA, at: T2 },
      acceptance: {
        by: LEADER,
        at: T3,
        words: { text: 'всё понятно', at: T3 },
      },
    });
    expect(progress).toEqual({
      accepted: 1,
      total: 2,
      submitted: 0,
      started: 0,
    });
    expect([lastMoveAt, lastAcceptedAt]).toEqual([T3, T3]);
  });

  it('событие — только у приёмки, с номером принятой стадии', () => {
    const project = withFirst('next');
    expectOk(project.startStage(2, VERA, T1));
    expectOk(project.submitStage(submission(2), VERA, T2));
    expect(project.pullEvents()).toEqual([]);

    expectOk(project.acceptStage({ stage: 2, words: 'да' }, LEADER, T3));

    expect(project.pullEvents()).toEqual([
      {
        name: 'projects.project.stageAccepted',
        payload: { projectId: ID, stage: 2 },
      },
    ]);
  });

  it('у проекта есть заказчик — принята с его слов, нет — своими', () => {
    const acceptance = (project: ProjectAr) =>
      project.details().stages[0]?.acceptance;

    expect(
      acceptance(withFirst('accepted', { customer: 'Мастерские' })),
    ).toMatchObject({ basis: 'customer', customer: 'Мастерские' });
    const own = acceptance(withFirst('accepted'));
    expect([own?.basis, own?.customer]).toEqual(['own', undefined]);
  });

  it('идут несколько сразу', () => {
    const project = withFirst('started');
    expectOk(project.startStage(2, VERA, T2));
    expect(project.details().progress.started).toBe(2);
  });

  it('новая стадия — не ход: дни хода и приёмки прежние', () => {
    const project = withFirst('accepted');

    expectOk(project.addStage(stageInput('Проба'), VERA, T3 + 1));

    const { lastMoveAt, lastAcceptedAt } = project.details();
    expect([lastMoveAt, lastAcceptedAt]).toEqual([T3, T3]);
  });

  it('после приёмки начали следующую — ход свежий, день приёмки прежний', () => {
    const project = withFirst('accepted');

    expectOk(project.startStage(2, VERA, T3 + 1));

    const { lastMoveAt, lastAcceptedAt } = project.details();
    expect([lastMoveAt, lastAcceptedAt]).toEqual([T3 + 1, T3]);
  });
});

describe('ProjectAr.peopleIds', () => {
  it('ведущий, кто сдал и кто принял', () => {
    const project = withStages(['Замысел', 'Показ']);
    for (const [stage, by] of [
      [1, LEADER],
      [2, VERA],
    ] as const) {
      expectOk(project.startStage(stage, by, T1));
      expectOk(project.submitStage(submission(stage), by, T1));
    }
    expect(new Set(project.peopleIds())).toEqual(new Set([VERA, LEADER]));

    const oleg = testUuid('oleg');
    expectOk(project.acceptStage({ stage: 2, words: 'да' }, oleg, T2));
    expect(new Set(project.peopleIds())).toEqual(new Set([VERA, LEADER, oleg]));
  });
});

const MOVES = {
  start: (project: ProjectAr, stage: number) =>
    project.startStage(stage, VERA, T3),
  submit: (project: ProjectAr, stage: number) =>
    project.submitStage(submission(stage), VERA, T3),
  accept: (project: ProjectAr, stage: number) =>
    project.acceptStage({ stage, words: 'да' }, LEADER, T3),
};

describe('ход не по порядку', () => {
  it.each([
    ['start', 'started', 4],
    ['start', 'submitted', 5],
    ['start', 'accepted', 6],
    ['submit', 'next', 3],
    ['submit', 'submitted', 5],
    ['submit', 'accepted', 6],
    ['accept', 'next', 3],
    ['accept', 'started', 4],
    ['accept', 'accepted', 6],
  ] as const)(
    '%s, когда %s, — отказ с нынешним состоянием',
    (move, state, records) => {
      const project = withFirst(state);

      const res = MOVES[move](project, 1);

      expect(expectErr(res, 'PROJECT_STAGE_WRONG_STATE').payload).toEqual({
        stage: 1,
        state,
      });
      expectUntouched(project, records);
    },
  );

  it.each(['start', 'submit', 'accept'] as const)(
    '%s: такой стадии нет — PROJECT_STAGE_NOT_FOUND',
    (move) => {
      const project = withFirst('next');

      const res = MOVES[move](project, 3);

      expect(expectErr(res, 'PROJECT_STAGE_NOT_FOUND').payload).toEqual({
        stage: 3,
      });
      expectUntouched(project, 3);
    },
  );
});
