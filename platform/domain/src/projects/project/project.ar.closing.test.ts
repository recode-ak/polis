import { describe, expect, it } from 'bun:test';
import type { Result } from 'dmg-core';
import { expectErr, expectOk } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  accept,
  allAccepted,
  create,
  expectUntouched,
  ID,
  LEADER,
  lastRecord,
  OLEG,
  type ProjectError,
  repo,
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

const reason = 'Заказчик передумал';
const REPO = repo('github.com/recode-ak/polis');

describe('ProjectAr.complete', () => {
  it('приняты все — выполнен: кто и когда; дни хода прежние; событие одно', () => {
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
    expect(project.pullEvents()).toEqual([
      { name: 'projects.project.completed', payload: { projectId: ID } },
    ]);
  });

  it.each([
    ['стадий нет', () => create(), 0, 0, 1],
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

describe('ProjectAr.stop', () => {
  it.each([
    ['без стадий', () => create(), 0],
    ['стадия сдана', () => withFirst('submitted'), 0],
    ['приняты все', () => allAccepted(), 1],
  ] as const)(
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
      expect(project.pullEvents()).toEqual([
        { name: 'projects.project.stopped', payload: { projectId: ID } },
      ]);
    },
  );
});

/** Действие и проект, где оно проходит, пока тот открыт. */
type Action = readonly [
  build: () => ProjectAr,
  act: (project: ProjectAr) => Result<unknown, ProjectError>,
];

const withRepo = () => {
  const project = create();
  expectOk(project.connectRepo(REPO, VERA, T1));
  return project;
};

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
  connectRepo: [create, (p) => p.connectRepo(REPO, VERA, T4)],
  disconnectRepo: [
    withRepo,
    (p) => p.disconnectRepo({ repo: REPO, reason }, VERA, T4),
  ],
  completeProject: [allAccepted, (p) => p.complete(LEADER, T4)],
  stopProject: [create, (p) => p.stop(reason, LEADER, T4)],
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

describe('закрытый проект больше не меняется', () => {
  it.each(Object.entries(ACTIONS))(
    '%s: в открытом проходит, в закрытом — PROJECT_CLOSED',
    (_, [build, act]) => {
      expect(act(build()).ok).toBe(true);

      const stopped = build();
      expectOk(stopped.stop(reason, LEADER, T4));
      const completed = allAccepted();
      expectOk(completed.complete(LEADER, T4));

      for (const project of [stopped, completed]) {
        project.pullEvents();
        const { records } = project.snapshot();
        const { state } = project.details();
        const { payload } = expectErr(act(project), 'PROJECT_CLOSED');
        expect(payload).toEqual({ state });
        expectUntouched(project, records.length);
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
      project.disconnectRepo({ repo: REPO, reason }, VERA, T4),
      project.complete(LEADER, T4),
    ];
    for (const res of late) expectErr(res, 'PROJECT_CLOSED');
  });

  it('слова исправляют и в нём: приёмку выполненного, причину остановки', () => {
    const completed = allAccepted({ customer: 'Мастерские' }, 'customer');
    expectOk(completed.complete(LEADER, T4));
    const words = { record: 5, field: 'words', text: 'принята' } as const;
    expectOk(completed.correctWords(words, LEADER, T4 + 1));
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
    const why = { record: 2, field: 'reason', text: 'Нет денег' } as const;
    expectOk(stopped.correctWords(why, LEADER, T4));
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

  it('имя остаётся за ним, репозитории видны, но свободны', () => {
    const completed = allAccepted();
    expectOk(completed.connectRepo(REPO, VERA, T3));
    const stopped = withRepo();
    expectOk(completed.complete(LEADER, T4));
    expectOk(stopped.stop(reason, LEADER, T4));
    for (const project of [completed, stopped]) {
      expect(project.hasHeldName('open-polis')).toBe(true);
      expect(project.details().repos).toMatchObject([{ repo: REPO.text }]);
      expect(project.occupies(REPO)).toBe(false);
    }
  });
});
