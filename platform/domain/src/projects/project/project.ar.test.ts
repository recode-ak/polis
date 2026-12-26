import { describe, expect, it } from 'bun:test';
import type { Result } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  create,
  expectUntouched,
  ID,
  LEADER,
  lastRecord,
  NO_PROGRESS,
  OLEG,
  order,
  POLIS,
  type ProjectError,
  said,
  stageInput,
  submission,
  T0,
  T1,
  T2,
  T3,
  TEAM,
  VERA,
  withFirst,
  withStages,
} from './project.ar.fixture';

describe('ProjectAr.create', () => {
  it('проект с заказчиком и сроком: план пуст, хода не было', () => {
    const project = create({ customer: 'Мастерские', due: '2027-06-01' });

    expect(project.details()).toEqual({
      projectId: ID,
      polisId: POLIS,
      name: 'open-polis',
      result: 'Любая компания живёт полисом',
      since: T0,
      customer: 'Мастерские',
      managerId: VERA,
      ownPolisId: undefined,
      due: '2027-06-01',
      firstDue: '2027-06-01',
      dueMoves: 0,
      resultChangedAt: undefined,
      state: 'open',
      closed: undefined,
      progress: NO_PROGRESS,
      lastMoveAt: undefined,
      lastAcceptedAt: undefined,
      stages: [],
      dropped: [],
    });
  });

  it('заказчик и срок не названы — их нет, а не пустая строка', () => {
    const { customer, due } = create().details();
    expect([customer, due]).toEqual([undefined, undefined]);
  });

  it('автор первой записи — кто завёл, а не руководитель проекта', () => {
    const mark = { kind: 'created', no: 1, at: T0, by: LEADER };
    expect(said(create())).toMatchObject([mark]);
  });
});

describe('ProjectAr.create: со своим полисом', () => {
  it('хранит полис, а не руководителя; первая запись — та же, с руководителем того дня', () => {
    const project = create({ ownPolisId: TEAM });
    const { managerId, ownPolisId, polisId } = project.details();
    expect({ managerId, ownPolisId, polisId }).toEqual({
      ...{ managerId: undefined, ownPolisId: TEAM, polisId: POLIS },
    });
    expect(project.ownPolisId).toBe(TEAM);
    expect(project.summary().ownPolisId).toBe(TEAM);
    expect(said(project)).toEqual(said(create()));
    expect(create().ownPolisId).toBeUndefined();
  });

  it('кто ведёт, сам не знает: руководителем не числит никого', () => {
    const project = create({ ownPolisId: TEAM });
    expect(project.isManagedBy(VERA)).toBe(false);
    expect(project.peopleIds()).toEqual([]);
    expectOk(project.stop('так', OLEG, T1));
    expect(project.peopleIds()).toEqual([OLEG]);
  });
});

describe('ProjectAr.addStage', () => {
  it('стадия впереди, со сроком или без; номер — в ответе и в записи', () => {
    const project = create();

    const input = { ...stageInput('Замысел'), due: '2027-03-01' };
    expect(expectOk(project.addStage(input, VERA, T1))).toBe(1);
    expect(expectOk(project.addStage(stageInput('Показ'), VERA, T1))).toBe(2);

    const { stages, progress } = project.details();
    expect(stages).toEqual([
      { stage: 1, state: 'next', ...input, firstDue: '2027-03-01' },
      {
        stage: 2,
        state: 'next',
        ...stageInput('Показ'),
        due: undefined,
        firstDue: undefined,
      },
    ]);
    expect(progress).toEqual({
      ...NO_PROGRESS,
      total: 2,
    });
    expect(lastRecord(project)).toMatchObject({
      kind: 'stageAdded',
      no: 3,
      at: T1,
      by: VERA,
      stage: 2,
    });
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

describe('ход стадии', () => {
  it('начата: идёт, это ход; записан автор и день', () => {
    const project = withFirst('started');

    const { stages, progress, lastMoveAt, lastAcceptedAt } = project.details();
    expect(stages.map(({ state }) => state)).toEqual(['started', 'next']);
    expect(progress).toEqual({
      ...NO_PROGRESS,
      total: 2,
      started: 1,
    });
    expect([lastMoveAt, lastAcceptedAt]).toEqual([T1, undefined]);
    expect(lastRecord(project)).toEqual({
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
      ...NO_PROGRESS,
      total: 2,
      submitted: 1,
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
      ...NO_PROGRESS,
      accepted: 1,
      total: 2,
    });
    expect([lastMoveAt, lastAcceptedAt]).toEqual([T3, T3]);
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
  it('руководитель проекта, кто сдал и кто принял', () => {
    const project = withStages(['Замысел', 'Показ']);
    for (const [stage, by] of [
      [1, LEADER],
      [2, VERA],
    ] as const) {
      expectOk(project.startStage(stage, by, T1));
      expectOk(project.submitStage(submission(stage), by, T1));
    }
    expect(new Set(project.peopleIds())).toEqual(new Set([VERA, LEADER]));

    const accepted = { stage: 2, words: 'да', basis: 'own' } as const;
    expectOk(project.acceptStage(accepted, OLEG, T2));
    expect(new Set(project.peopleIds())).toEqual(new Set([VERA, LEADER, OLEG]));
  });

  it('руководитель проекта, который ничего не записал', () => {
    expect(create().peopleIds()).toEqual([VERA]);
  });

  it('кто вернул, убрал стадию и закрыл проект', () => {
    const project = withFirst('submitted');
    expectOk(project.returnStage({ stage: 1, words: 'нет' }, OLEG, T3));
    expect(project.peopleIds()).toContain(OLEG);

    const reason = 'лишняя';
    const [remover, closer] = [testUuid('remover'), testUuid('closer')];
    expectOk(project.removeStage({ stage: 1, reason }, remover, T3));
    expectOk(project.stop(reason, closer, T3));
    expect(new Set(project.peopleIds())).toEqual(
      new Set([VERA, OLEG, remover, closer]),
    );
  });
});

const MOVES = {
  start: (project: ProjectAr, stage: number) =>
    project.startStage(stage, VERA, T3),
  submit: (project: ProjectAr, stage: number) =>
    project.submitStage(submission(stage), VERA, T3),
  // Заказчика у проекта нет: порядок и номер сверяют раньше, чем это.
  accept: (project: ProjectAr, stage: number) => {
    const said = { stage, words: 'да', basis: 'customer' } as const;
    return project.acceptStage(said, LEADER, T3);
  },
  return: (project: ProjectAr, stage: number) =>
    project.returnStage({ stage, words: 'не то' }, LEADER, T3),
  change: (project: ProjectAr, stage: number) =>
    project.changeStage({ stage, name: 'Проба', reason: 'так' }, VERA, T3),
  moveDue: (project: ProjectAr, stage: number) =>
    project.moveStageDue({ stage, due: '2027-04-01', reason: 'так' }, VERA, T3),
  split: (project: ProjectAr, stage: number) => {
    const parts = [stageInput('Раз'), stageInput('Два')];
    return project.splitStage({ stage, parts, reason: 'так' }, VERA, T3);
  },
  remove: (project: ProjectAr, stage: number) =>
    project.removeStage({ stage, reason: 'так' }, VERA, T3),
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
    ['return', 'next', 3],
    ['return', 'started', 4],
    ['return', 'accepted', 6],
    ['change', 'submitted', 5],
    ['change', 'accepted', 6],
    ['moveDue', 'submitted', 5],
    ['moveDue', 'accepted', 6],
    ['split', 'submitted', 5],
    ['split', 'accepted', 6],
    ['remove', 'submitted', 5],
    ['remove', 'accepted', 6],
  ] as const)(
    '%s, когда %s, — отказ с нынешним состоянием',
    (move, state, records) => {
      const project = withFirst(state);

      const res: Result<unknown, ProjectError> = MOVES[move](project, 1);

      expect(expectErr(res, 'PROJECT_STAGE_WRONG_STATE').payload).toEqual({
        stage: 1,
        state,
      });
      expectUntouched(project, records);
    },
  );

  it.each([
    'start',
    'submit',
    'accept',
    'return',
    'change',
    'moveDue',
    'split',
    'remove',
  ] as const)('%s: такой стадии нет — PROJECT_STAGE_NOT_FOUND', (move) => {
    const project = withFirst('next');

    const res: Result<unknown, ProjectError> = MOVES[move](project, 3);

    expect(expectErr(res, 'PROJECT_STAGE_NOT_FOUND').payload).toEqual({
      stage: 3,
    });
    expectUntouched(project, 3);
  });
});
