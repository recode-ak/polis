import { describe, expect, it } from 'bun:test';
import type { DomainError, Result } from 'dmg-core';
import { expectErr, expectOk } from 'dmg-core/testing';
import { Acceptors, Company } from './company';
import { goalOf, submit } from './goal-tree.fixture';
import type { ProjectAr } from './project.ar';
import {
  allAccepted,
  create,
  LEADER,
  OLEG,
  submission,
  T2,
  T3,
  TEAM,
  VERA,
  withFirst,
} from './project.ar.fixture';

// Вести приложению-хозяину: стадия ждёт приёмки, чем кончилось, кто принимает.

const DEV = 'u7-dev';
const reason = 'Уезжаю';
const KINDS = [
  ...['stageAwaits', 'stageBack', 'stagePassed'],
  ...['closed', 'acceptorChanged'],
  ...['nestedAwaits', 'nestedBack', 'nestedClosed'],
];
/** Вести с прошлого вопроса: какая и что в ней. */
const told = (project: ProjectAr): readonly object[] =>
  project
    .pullEvents()
    .map(({ name, payload }) => ({ kind: name.split('.').at(-1), payload }))
    .filter(({ kind = '' }) => KINDS.includes(kind));

/** Дело без вестей о прошлом. */
const quiet = (project: ProjectAr) => {
  project.pullEvents();
  return project;
};
const about = (project: ProjectAr, polisId = project.polisId) => ({
  ...{ app: DEV, projectId: project.uuid, polisId },
});
const own = { ownPolisId: TEAM };
/** Принимать здесь вправе только эти. */
const acceptors = (...ids: readonly string[]) =>
  new Acceptors(
    new Company({ members: [] }),
    ids.map((personId) => ({ person: { personId }, periods: [{}] })),
  );

type Act = (project: ProjectAr, owner?: string) => Result<unknown, DomainError>;
type Case = readonly [
  kind: string,
  before: () => ProjectAr,
  act: Act,
  more: object,
];

const accepted = { stage: 1, words: 'да', basis: 'own' } as const;
const returned = { stage: 1, words: 'нет цен' };
const cases: readonly Case[] = [
  [
    'stageAwaits',
    () => withFirst('started'),
    (one, owner) => one.submitStage(submission(1), VERA, T2, owner),
    { stage: 1 },
  ],
  [
    'stageBack',
    () => withFirst('submitted'),
    (one, owner) => one.returnStage(returned, LEADER, T3, owner),
    { stage: 1 },
  ],
  [
    'stagePassed',
    () => withFirst('submitted'),
    (one, owner) => one.acceptStage(accepted, LEADER, T3, owner),
    { stage: 1 },
  ],
  [
    'closed',
    allAccepted,
    (one, owner) => one.complete(LEADER, T3, undefined, undefined, owner),
    { outcome: 'completed' },
  ],
  [
    'closed',
    create,
    (one, owner) => one.stop(reason, LEADER, T3, undefined, owner),
    { outcome: 'stopped' },
  ],
  [
    'closed',
    create,
    (one, owner) => one.cancel(reason, LEADER, T3, undefined, owner),
    { outcome: 'cancelled' },
  ],
  [
    'closed',
    () => create(own),
    (one, owner) => one.become('department', reason, LEADER, T3, owner),
    { outcome: 'became' },
  ],
  [
    'acceptorChanged',
    create,
    (one, owner) =>
      one.assignAcceptor({ acceptorId: OLEG, reason }, LEADER, T3, owner),
    { acceptorId: OLEG },
  ],
];

describe('ProjectAr: вести', () => {
  it.each(cases)(
    '%s — одна, без слов; хозяина нет — ни одной; отказ — тоже',
    (kind, before, act, more) => {
      const project = quiet(before());
      const polisId = project.ownPolisId ?? project.polisId;
      expectOk(act(project, DEV));
      expect(told(project)).toEqual([
        { kind, payload: { ...about(project, polisId), ...more } },
      ]);
      expect(act(project, DEV).ok).toBe(false);
      expect(told(project)).toEqual([]);

      const silent = quiet(before());
      expectOk(act(silent));
      expect(told(silent)).toEqual([]);
    },
  );

  it('у проекта со своим полисом — его полис, а не тот, где стоит', () => {
    const project = quiet(withFirst('started', own));
    expectOk(project.submitStage(submission(1), VERA, T2, DEV));
    expect(told(project)).toMatchObject([{ payload: { polisId: TEAM } }]);
  });

  it('перенос прошлого, happened, — вести о закрытии нет', () => {
    const happened = { day: '2025-05-14', imported: true } as const;
    const ends: readonly ((one: ProjectAr) => Result<void, DomainError>)[] = [
      (one) => one.complete(LEADER, T3, 'сдали', happened, DEV),
      (one) => one.stop(reason, LEADER, T3, happened, DEV),
      (one) => one.cancel(reason, LEADER, T3, happened, DEV),
    ];
    for (const end of ends) {
      const project = quiet(create());
      expectOk(end(project));
      expect(project.isOpen).toBe(false);
      expect(told(project)).toEqual([]);
    }
  });
});

describe('ProjectAr: вести о вложенной', () => {
  const top = goalOf('Сайт');
  const nested = () => goalOf('Каталог', top);
  const started = () => {
    const goal = nested();
    expectOk(goal.startGoal(VERA, T2));
    return goal;
  };
  const sent = { ready: 'Макет', where: 'figma' };
  const said = { words: 'да', basis: 'own' } as const;
  const steps: readonly Case[] = [
    [
      'nestedAwaits',
      started,
      (one, owner) => one.submitGoal(sent, VERA, T2, owner),
      {},
    ],
    [
      'nestedBack',
      () => submit(nested()),
      (one, owner) => one.returnGoal(said, {}, LEADER, T3, owner),
      {},
    ],
    [
      'nestedClosed',
      () => submit(nested()),
      (one, owner) => one.acceptGoal(said, {}, LEADER, T3, owner),
      { outcome: 'completed' },
    ],
    [
      'nestedClosed',
      nested,
      (one, owner) => one.complete({ app: DEV }, T3, 'да', undefined, owner),
      { outcome: 'completed' },
    ],
    [
      'nestedClosed',
      nested,
      (one, owner) => one.stop(reason, LEADER, T3, undefined, owner),
      { outcome: 'stopped' },
    ],
    [
      'nestedClosed',
      nested,
      (one, owner) => one.cancel(reason, LEADER, T3, undefined, owner),
      { outcome: 'cancelled' },
    ],
  ];

  it.each(steps)(
    '%s — одна, с внешней; прежнего вида нет; хозяина нет, отказ — ни одной',
    (kind, before, act, more) => {
      const goal = quiet(before());
      expectOk(act(goal, DEV));
      const payload = { ...about(goal), goalId: top.uuid, ...more };
      expect(told(goal)).toEqual([{ kind, payload }]);
      expect(act(goal, DEV).ok).toBe(false);
      expect(told(goal)).toEqual([]);

      const silent = quiet(before());
      expectOk(act(silent));
      expect(told(silent)).toEqual([]);
    },
  );

  it('перенос прошлого — вести нет; начали, сменили принимающего — тоже', () => {
    const happened = { day: '2025-05-14', imported: true } as const;
    const past = quiet(nested());
    expectOk(past.complete({ app: DEV }, T3, 'сдали', happened, DEV));
    expect(told(past)).toEqual([]);
    const goal = quiet(started());
    expect(told(goal)).toEqual([]);
    const named = { acceptorId: OLEG, reason };
    expectOk(goal.assignAcceptor(named, LEADER, T3, DEV));
    expect(told(goal)).toEqual([]);
  });
});

describe('ProjectAr: сменился принимающий', () => {
  const withAcceptor = () => {
    const project = create();
    expectOk(project.assignAcceptor({ acceptorId: OLEG, reason }, LEADER, T2));
    return quiet(project);
  };

  it('сняли — весть без имени; того же назвали — отказ без вести', () => {
    const project = withAcceptor();
    const same = { acceptorId: OLEG, reason };
    const res = project.assignAcceptor(same, LEADER, T3, DEV);
    expectErr(res, 'PROJECT_NOTHING_CHANGED');
    expect(told(project)).toEqual([]);
    const none = { acceptorId: null, reason };
    expectOk(project.assignAcceptor(none, LEADER, T3, DEV));
    expect(told(project)).toEqual([
      { kind: 'acceptorChanged', payload: about(project) },
    ]);
  });

  const give = (project: ProjectAr, stay: Acceptors, owner?: string) => {
    const ownPolis = { polisId: TEAM, name: 'Команда' };
    const input = { ownPolis, managerId: VERA, reason, acceptors: stay };
    expectOk(project.giveOwnPolis(input, LEADER, T3, owner));
    return told(project);
  };
  const hand = (project: ProjectAr, stay: Acceptors, owner?: string) => {
    const polis = { polisId: TEAM, name: 'Команда' };
    const input = { polis, fromName: 'u7-dev', reason, acceptors: stay };
    expectOk(project.transfer(input, LEADER, T3, owner));
    return told(project);
  };

  it.each([
    ['получил свой полис', give],
    ['передан', hand],
  ])(
    '%s, и принимающего там нет — весть новому полису; остался или его не было — нет',
    (_, act) => {
      const project = withAcceptor();
      expect(act(project, acceptors(VERA), DEV)).toEqual([
        { kind: 'acceptorChanged', payload: about(project, TEAM) },
      ]);
      expect(act(withAcceptor(), acceptors(OLEG), DEV)).toEqual([]);
      expect(act(quiet(create()), acceptors(VERA), DEV)).toEqual([]);
      expect(act(withAcceptor(), acceptors(VERA))).toEqual([]);
    },
  );
});
