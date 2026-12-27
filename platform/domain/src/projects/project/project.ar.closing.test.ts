import { describe, expect, it } from 'bun:test';
import type { Result } from 'dmg-core';
import { expectErr, expectOk } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  accept,
  allAccepted,
  create,
  expectUntouched,
  LEADER,
  lastRecord,
  OLEG,
  type ProjectError,
  stageInput,
  submission,
  T1,
  T2,
  T3,
  T4,
  VERA,
  withFirst,
  withStages,
} from './project.ar.fixture';
import { ProjectErrors } from './project.errors';

const reason = 'Заказчик передумал';
const words = 'Сайт открыт\nи принимает заказы';

/** В плане пусто: единственную стадию убрали. */
const emptied = () => {
  const project = withStages(['Замысел']);
  expectOk(project.removeStage({ stage: 1, reason }, VERA, T1));
  return project;
};

describe('ProjectAr.complete', () => {
  it('приняты все — выполнен: кто и когда; дни хода прежние', () => {
    const project = allAccepted();

    expectOk(project.complete(LEADER, T4));

    const { state, closed, lastMoveAt, lastAcceptedAt } = project.details();
    expect(state).toBe('completed');
    expect(closed).toEqual({ by: LEADER, at: T4 });
    expect(lastMoveAt).toBe(T3);
    expect(lastAcceptedAt).toBe(T3);
    expect(lastRecord(project)).toEqual({
      kind: 'completed',
      no: 6,
      at: T4,
      by: LEADER,
    });
  });

  it.each([
    ['стадий нет, слов тоже', () => create(), 0, 0, 1],
    ['все убрали, слов нет', () => emptied(), 0, 0, 3],
    ['ни одна не принята', () => withStages(['А', 'Б']), 0, 2, 3],
    ['сдана, но не принята', () => withFirst('submitted'), 0, 2, 5],
    ['принята одна из двух', () => withFirst('accepted'), 1, 2, 6],
  ] as const)(
    '%s — PROJECT_STAGES_NOT_ACCEPTED',
    (_, build, accepted, total, records) => {
      const project = build();
      const res = project.complete(LEADER, T4);
      const { payload } = expectErr(res, 'PROJECT_STAGES_NOT_ACCEPTED');
      expect(payload).toEqual({ accepted, total });
      expectUntouched(project, records);
      expect(project.details().state).toBe('open');
    },
  );

  it.each([
    ['стадий не было', () => create(), 0],
    ['все убрали', () => emptied(), 1],
  ] as const)(
    '%s — выполнен со словами, что приняли: в деле и в записи',
    (_, build, removed) => {
      const project = build();

      expectOk(project.complete(LEADER, T4, words));

      const { state, closed, progress } = project.details();
      expect(state).toBe('completed');
      expect(closed).toEqual({
        by: LEADER,
        at: T4,
        words: { text: words, at: T4 },
      });
      expect(progress).toMatchObject({ accepted: 0, total: 0, removed });
      expect(project.summary().closed).toEqual(closed);
      expect(lastRecord(project)).toMatchObject({
        ...{ kind: 'completed', at: T4, by: LEADER, words },
      });
    },
  );

  it('стадии приняты — слова по желанию; непринятые словами не обойти', () => {
    const done = allAccepted();
    expectOk(done.complete(LEADER, T4, words));
    expect(done.details().closed?.words).toEqual({ text: words, at: T4 });

    const half = withFirst('accepted');
    const res = half.complete(LEADER, T4, words);
    const { payload } = expectErr(res, 'PROJECT_STAGES_NOT_ACCEPTED');
    expect(payload).toEqual({ accepted: 1, total: 2 });
    expectUntouched(half, 6);
  });

  it('отказ «выполненным не закрыть» называет выход и там, где стадий нет', () => {
    const { label, description } = ProjectErrors.STAGES_NOT_ACCEPTED;
    expect(label).toContain('не сказано, что приняли');
    for (const way of ['words', 'stopProject', 'cancelProject', 'total: 0']) {
      expect(description).toContain(way);
    }
  });

  it('добавил мелочь, убрал трудное — выполнен, но перемены плана на виду', () => {
    const project = withStages(['А', 'Трудное', 'Ещё труднее', 'Самое']);
    accept(project, 1);
    for (const name of ['Мелочь', 'Ещё мелочь']) {
      const stage = expectOk(project.addStage(stageInput(name), VERA, T3));
      accept(project, stage);
    }
    for (const stage of [2, 3, 4]) {
      expectOk(project.removeStage({ stage, reason }, VERA, T3));
    }
    expectOk(project.complete(LEADER, T4));

    const seen = {
      state: 'completed',
      progress: { accepted: 3, total: 3, removed: 3, addedAfterStart: 2 },
    };
    expect(project.details()).toMatchObject(seen);
    expect(project.summary()).toMatchObject(seen);
  });
});

const OPEN_DEALS = [
  ['без стадий', () => create(), 0],
  ['стадия сдана', () => withFirst('submitted'), 0],
  ['приняты все', () => allAccepted(), 1],
] as const;

describe('ProjectAr.stop', () => {
  it.each(OPEN_DEALS)(
    '%s — остановлен с причиной; принятое видно',
    (_, build, accepted) => {
      const project = build();

      expectOk(project.stop(reason, LEADER, T4));

      const { state, closed, progress } = project.details();
      expect(state).toBe('stopped');
      expect(closed).toEqual({
        by: LEADER,
        at: T4,
        reason: { text: reason, at: T4 },
      });
      expect(progress.accepted).toBe(accepted);
      expect(lastRecord(project)).toMatchObject({
        kind: 'stopped',
        at: T4,
        by: LEADER,
        reason,
      });
    },
  );

  it('признаков отмены и перевода нет ни в деле, ни в записи', () => {
    const project = create();
    expectOk(project.stop(reason, LEADER, T4));
    for (const mark of ['cancelled', 'became']) {
      expect(project.snapshot().closed).not.toHaveProperty(mark);
      expect(lastRecord(project)).not.toHaveProperty(mark);
    }
  });
});

describe('ProjectAr.cancel', () => {
  it.each(OPEN_DEALS)(
    '%s — отменён: остановлен с признаком и причиной; принятое видно',
    (_, build, accepted) => {
      const project = build();

      expectOk(project.cancel(reason, LEADER, T4));

      const { state, closed, progress } = project.details();
      expect(state).toBe('stopped');
      expect(closed).toEqual({
        ...{ by: LEADER, at: T4, cancelled: true },
        reason: { text: reason, at: T4 },
      });
      expect(progress.accepted).toBe(accepted);
      expect(project.summary().closed).toEqual(closed);
      expect(lastRecord(project)).toMatchObject({
        ...{ kind: 'stopped', at: T4, by: LEADER, reason, cancelled: true },
      });
    },
  );
});

/** Действие и проект, где оно проходит, пока тот открыт. */
type Action = readonly [
  build: () => ProjectAr,
  act: (project: ProjectAr) => Result<unknown, ProjectError>,
];

const next = () => withFirst('next');
const submitted = () => withFirst('submitted');
const stage = 1;
const parts = [stageInput('Раз'), stageInput('Два')];

const ACTIONS: Readonly<Record<string, Action>> = {
  changeProject: [
    create,
    (p) => p.changeDetails({ name: 'polis', reason }, LEADER, T4),
  ],
  assignManager: [
    create,
    (p) => p.assignManager({ managerId: OLEG, reason }, LEADER, T4),
  ],
  completeProject: [allAccepted, (p) => p.complete(LEADER, T4)],
  stopProject: [create, (p) => p.stop(reason, LEADER, T4)],
  cancelProject: [create, (p) => p.cancel(reason, LEADER, T4)],
  addStage: [create, (p) => p.addStage(stageInput('Проба'), VERA, T4)],
  changeStage: [
    next,
    (p) => p.changeStage({ stage, name: 'Суть', reason }, VERA, T4),
  ],
  moveStageDue: [
    next,
    (p) => p.moveStageDue({ stage, due: '2027-04-01', reason }, VERA, T4),
  ],
  splitStage: [next, (p) => p.splitStage({ stage, parts, reason }, VERA, T4)],
  removeStage: [next, (p) => p.removeStage({ stage, reason }, VERA, T4)],
  startStage: [next, (p) => p.startStage(stage, VERA, T4)],
  submitStage: [
    () => withFirst('started'),
    (p) => p.submitStage(submission(stage), VERA, T4),
  ],
  acceptStage: [
    submitted,
    (p) => p.acceptStage({ stage, words: 'да', basis: 'own' }, LEADER, T4),
  ],
  returnStage: [
    submitted,
    (p) => p.returnStage({ stage, words: 'нет' }, LEADER, T4),
  ],
};

describe('ProjectAr.become', () => {
  it.each(OPEN_DEALS)(
    '%s — остановлен с новым видом полиса и причиной; стадии как были',
    (_, build, accepted) => {
      const project = build();
      const { stages } = project.details();

      expectOk(project.become('department', reason, LEADER, T4));

      const { state, closed, progress, ...now } = project.details();
      expect(state).toBe('stopped');
      expect(closed).toEqual({
        ...{ by: LEADER, at: T4, became: 'department' },
        reason: { text: reason, at: T4 },
      });
      expect(progress.accepted).toBe(accepted);
      expect(now.stages).toEqual(stages);
      expect(project.summary().closed).toEqual(closed);
      expect(lastRecord(project)).toMatchObject({
        ...{ kind: 'stopped', at: T4, by: LEADER, reason },
        became: 'department',
      });
      expect(lastRecord(project)).not.toHaveProperty('cancelled');
    },
  );

  it('слова исправляют, как причину остановки; новый вид прежний', () => {
    const project = create();
    expectOk(project.become('company', reason, LEADER, T2));
    const why = { record: 2, field: 'reason', was: reason } as const;
    expectOk(project.correctWords({ ...why, text: 'Растём' }, LEADER, T4));
    expect(project.details().closed).toMatchObject({
      became: 'company',
      reason: { text: 'Растём', previous: [{ text: reason, at: T2 }] },
    });
  });
});

describe('закрытый проект больше не меняется', () => {
  it.each(Object.entries(ACTIONS))(
    '%s: в открытом проходит, в закрытом — PROJECT_CLOSED',
    (_, [build, act]) => {
      expect(act(build()).ok).toBe(true);

      const stopped = build();
      expectOk(stopped.stop(reason, LEADER, T4));
      const completed = allAccepted();
      expectOk(completed.complete(LEADER, T4));
      const cancelled = build();
      expectOk(cancelled.cancel(reason, LEADER, T4));
      const became = build();
      expectOk(became.become('department', reason, LEADER, T4));

      for (const [project, said] of [
        [stopped, { state: 'stopped' }],
        [completed, { state: 'completed' }],
        [cancelled, { state: 'stopped', cancelled: true }],
        [became, { state: 'stopped', became: 'department' }],
      ] as const) {
        const { lastRecord } = project.snapshot();
        const { payload } = expectErr(act(project), 'PROJECT_CLOSED');
        expect(payload).toStrictEqual(said);
        expectUntouched(project, lastRecord);
      }
    },
  );

  it('закрыт — раньше, чем «стадии нет», «нет заказчика» и «ничего не меняется»', () => {
    const project = withFirst('submitted');
    expectOk(project.stop(reason, LEADER, T4));
    const said = { stage, words: 'да', basis: 'customer' } as const;
    const late: Result<unknown, ProjectError>[] = [
      project.acceptStage(said, LEADER, T4),
      project.startStage(9, VERA, T4),
      project.addStage({ ...stageInput('Проба'), before: 9 }, VERA, T4),
      project.changeDetails({ name: 'open-polis', reason }, LEADER, T4),
      project.assignManager({ managerId: VERA, reason }, LEADER, T4),
      project.complete(LEADER, T4),
    ];
    for (const res of late) expectErr(res, 'PROJECT_CLOSED');
  });

  it('слова закрытия и причину отмены исправляют в деле и записью; признак прежний', () => {
    const completed = create();
    expectOk(completed.complete(LEADER, T2, words));
    const fix = { record: 2, field: 'words', was: words } as const;
    const better = 'Сайт открыт';
    expectOk(completed.correctWords({ ...fix, text: better }, LEADER, T4));
    expect(completed.details().closed?.words).toEqual({
      ...{ text: better, at: T4 },
      previous: [{ text: words, at: T2 }],
    });
    expect(lastRecord(completed)).toMatchObject({
      ...{ kind: 'wordsCorrected', record: 2, field: 'words', text: better },
    });

    const cancelled = create();
    expectOk(cancelled.cancel(reason, LEADER, T2));
    const why = { record: 2, field: 'reason', was: reason } as const;
    expectOk(cancelled.correctWords({ ...why, text: 'Дубль' }, LEADER, T4));
    expect(cancelled.details().closed).toEqual({
      ...{ by: LEADER, at: T2, cancelled: true },
      reason: {
        ...{ text: 'Дубль', at: T4 },
        previous: [{ text: reason, at: T2 }],
      },
    });
  });

  it('слова исправляют и в нём: приёмку выполненного, причину остановки', () => {
    const completed = allAccepted({ customer: 'Мастерские' }, 'customer');
    expectOk(completed.complete(LEADER, T4));
    const words = { record: 5, field: 'words', was: 'да' } as const;
    const fixed = { ...words, text: 'принята' };
    expectOk(completed.correctWords(fixed, LEADER, T4 + 1));
    expect(completed.details()).toMatchObject({
      state: 'completed',
      closed: { by: LEADER, at: T4 },
      stages: [
        {
          acceptance: {
            words: { text: 'принята', previous: [{ text: 'да', at: T3 }] },
            customer: 'Мастерские',
          },
        },
      ],
    });

    const stopped = create();
    expectOk(stopped.stop(reason, LEADER, T2));
    const why = { record: 2, field: 'reason', was: reason } as const;
    const money = { ...why, text: 'Нет денег' };
    expectOk(stopped.correctWords(money, LEADER, T4));
    expect(stopped.details().closed).toEqual({
      by: LEADER,
      at: T2,
      reason: {
        text: 'Нет денег',
        at: T4,
        previous: [{ text: reason, at: T2 }],
      },
    });
  });

  it('заказчик прежних приёмок остаётся, сменить заказчика уже нельзя', () => {
    const project = withStages(['А', 'Б'], { customer: 'Мастерские' });
    accept(project, 1, { basis: 'customer' });
    const changed = { customer: 'Клиника', reason };
    expectOk(project.changeDetails(changed, LEADER, T3));
    expectOk(project.stop(reason, LEADER, T4));

    const clear = { customer: null, reason };
    expectErr(project.changeDetails(clear, LEADER, T4), 'PROJECT_CLOSED');

    const { customer, stages } = project.details();
    expect(customer).toBe('Клиника');
    expect(stages[0]?.acceptance?.customer).toBe('Мастерские');
  });

  it('имя остаётся за ним', () => {
    const completed = allAccepted();
    const stopped = create();
    const cancelled = create();
    expectOk(completed.complete(LEADER, T4));
    expectOk(stopped.stop(reason, LEADER, T4));
    expectOk(cancelled.cancel(reason, LEADER, T4));
    for (const project of [completed, stopped, cancelled]) {
      expect(project.hasHeldName('open-polis')).toBe(true);
    }
  });
});
