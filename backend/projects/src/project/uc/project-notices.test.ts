import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef } from '@polis/domain/polis/contract';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { createProjectsModule } from '../../projects.module';
import {
  as,
  fromApp,
  GOALS,
  GULNARA,
  LEADER,
  MARAT,
  OLEG,
  OUTER,
  POLIS,
  PROJECT,
  ProjectUcStand,
  polisAnswer,
  T0,
  TEAM,
  VERA,
} from './project-uc.fixture';

// Вести о деле — хозяину того полиса, который им управляет.

const HOME = 'u7-dev';
const TEAM_APP = 'team-app';
const reason = 'Так решили';

let stand: ProjectUcStand;
beforeEach(() => {
  stand = new ProjectUcStand();
  stand.owners = { [POLIS]: HOME, [TEAM]: TEAM_APP };
  stand.team(VERA, 'project', POLIS, { organizers: [VERA, MARAT] });
  stand.participants({ [POLIS]: [GULNARA] });
});

const act = (uc: string, input: object, app?: string) =>
  createProjectsModule(stand.deps).dispatch(
    { uc, input: { projectId: PROJECT, ...input } } as never,
    as(MARAT),
    fromApp(app),
  );

type Before = NonNullable<Parameters<ProjectUcStand['seed']>[0]>;
const words = 'да';
const submission = { stage: 1, ready: 'Готово', where: 'docs' };
const STEPS: readonly (readonly [string, Before, object, object])[] = [
  ['submitStage', 'started', submission, { kind: 'stageAwaits', stage: 1 }],
  [
    ...(['returnStage', 'submitted'] as const),
    { stage: 1, words, basis: 'own' },
    { kind: 'stageBack', stage: 1 },
  ],
  [
    ...(['acceptStage', 'submitted'] as const),
    { stage: 1, words, basis: 'own' },
    { kind: 'stagePassed', stage: 1 },
  ],
  [
    ...(['completeProject', 'accepted', {}] as const),
    { kind: 'closed', outcome: 'completed' },
  ],
  [
    ...(['stopProject', 'next', { reason }] as const),
    { kind: 'closed', outcome: 'stopped' },
  ],
  [
    ...(['cancelProject', 'next', { reason }] as const),
    { kind: 'closed', outcome: 'cancelled' },
  ],
  [
    ...(['assignAcceptor', 'next', { acceptorId: MARAT, reason }] as const),
    { kind: 'acceptorChanged', acceptorId: MARAT },
  ],
];

describe('вести о деле', () => {
  it.each(STEPS)(
    '%s: у цели — хозяину её полиса, у проекта — хозяину его своего',
    async (uc, before, input, more) => {
      const about = { projectId: PROJECT };
      stand.seed(before);
      expectOk(await act(uc, input, HOME));
      expect(stand.told()).toEqual([
        { ...about, app: HOME, polisId: POLIS, ...more },
      ]);

      stand.seed(before, { ownPolisId: TEAM });
      expectOk(await act(uc, input, TEAM_APP));
      expect(stand.told()).toEqual([
        { ...about, app: TEAM_APP, polisId: TEAM, ...more },
      ]);
    },
  );

  it.each(STEPS)(
    '%s: хозяин не назван — вести нет; отказ — тоже',
    async (uc, before, input) => {
      stand.owners = {};
      stand.seed(before);
      expectOk(await act(uc, input));
      expect(stand.recorded()).toHaveLength(1);
      expect(stand.told()).toEqual([]);

      stand.owners = { [POLIS]: HOME };
      stand.seed(before);
      expectErr(await act(uc, input, 'other-app'), 'POLIS_OWNER_APP_OTHER');
      expect(stand.told()).toEqual([]);
    },
  );

  it.each(['completeProject', 'stopProject', 'cancelProject'])(
    '%s с днём события — перенос прошлого: вести нет',
    async (uc) => {
      stand.seed('accepted');
      const happened = { day: '2025-05-14', imported: true };
      const why = uc === 'completeProject' ? {} : { reason };
      expectOk(await act(uc, { ...why, happened }, HOME));
      expect(stand.recorded()).toHaveLength(1);
      expect(stand.told()).toEqual([]);
    },
  );

  it('changePolisKind: дело закрыто — весть хозяину самого полиса', async () => {
    stand.seed('next', { ownPolisId: TEAM });
    const input = { polisId: TEAM, kind: 'department', basis: reason };
    const res = await createProjectsModule(stand.deps).dispatch(
      { uc: 'changePolisKind', input } as never,
      as(MARAT),
      fromApp(TEAM_APP),
    );
    expectOk(res);
    expect(stand.told()).toEqual([
      {
        ...{ kind: 'closed', app: TEAM_APP, projectId: PROJECT },
        ...{ polisId: TEAM, outcome: 'became' },
      },
    ]);
  });
});

describe('вести о вложенной', () => {
  const own = { words, basis: 'own' };
  const send = (uc: string, input: object, by = VERA) =>
    createProjectsModule(stand.deps).dispatch(
      { uc, input } as never,
      as(by),
      fromApp(HOME),
    );

  it.each([
    ['submitGoal', GOALS.started, submission, { kind: 'nestedAwaits' }],
    ['returnGoal', GOALS.submitted, own, { kind: 'nestedBack' }],
    [
      ...(['acceptGoal', GOALS.submitted, own] as const),
      { kind: 'nestedClosed', outcome: 'completed' },
    ],
    [
      ...(['stopProject', GOALS.next, { reason }] as const),
      { kind: 'nestedClosed', outcome: 'stopped' },
    ],
    [
      ...(['cancelProject', GOALS.next, { reason }] as const),
      { kind: 'nestedClosed', outcome: 'cancelled' },
    ],
  ])(
    '%s — хозяину полиса, где она стоит, с внешней',
    async (uc, id, input, more) => {
      stand.members(LEADER, VERA, OLEG, MARAT);
      stand.seedGoals();
      const { stage: _, ...said } = { stage: 1, ...input };
      // Останавливает организатор, остальное — руководитель внешней.
      const by =
        more.kind === 'nestedClosed' && 'reason' in said ? MARAT : VERA;
      expectOk(await send(uc, { projectId: id, ...said }, by));
      expect(stand.told()).toEqual([
        { app: HOME, projectId: id, polisId: POLIS, goalId: OUTER, ...more },
      ]);
    },
  );

  it('В18: принимающего сменили у внешней — весть о ней; у вложенной — ни одной', async () => {
    stand.seedGoals();
    const named = { acceptorId: GULNARA, reason };
    stand.team();
    stand.participants({ [POLIS]: [GULNARA] });
    expectOk(
      await send('assignAcceptor', { projectId: OUTER, ...named }, MARAT),
    );
    expect(stand.told()).toMatchObject([
      { kind: 'acceptorChanged', projectId: OUTER },
    ]);
    const input = { projectId: GOALS.next, ...named };
    expectOk(await send('assignAcceptor', input, MARAT));
    expect(stand.told()).toEqual([]);
  });
});

describe('принимающий снят попутно', () => {
  const nameAcceptor = () =>
    stand.given((project) =>
      project.assignAcceptor({ acceptorId: GULNARA, reason }, LEADER, T0),
    );
  const dropped = (app: string, polisId: string) => [
    { kind: 'acceptorChanged', app, projectId: PROJECT, polisId },
  ];

  it('giveOwnPolis — весть хозяину нового своего полиса; принимающего не было — нет', async () => {
    stand.seed();
    nameAcceptor();
    expectOk(await act('giveOwnPolis', { ownPolisId: TEAM, reason }, HOME));
    expect(stand.told()).toEqual(dropped(TEAM_APP, TEAM));

    stand.seed();
    expectOk(await act('giveOwnPolis', { ownPolisId: TEAM, reason }, HOME));
    expect(stand.told()).toEqual([]);
  });

  it('transferProject — весть хозяину нового полиса, прежнему — нет', async () => {
    const next = testUuid('next-polis');
    stand.owners = { [POLIS]: HOME, [next]: TEAM_APP };
    stand.polis.answer(GetPolisUcDef, (input) => {
      const polisId = 'polisId' in input ? input.polisId : '';
      const polis = { polisId, name: 'Полис', ownerApp: stand.owners[polisId] };
      return polisAnswer(polis, [LEADER, VERA, OLEG, MARAT], [LEADER, MARAT]);
    });
    stand.seed();
    nameAcceptor();
    expectOk(await act('transferProject', { polisId: next, reason }, HOME));
    expect(stand.told()).toEqual(dropped(TEAM_APP, next));
  });
});
