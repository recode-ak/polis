import { beforeEach, describe, expect, it } from 'bun:test';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { AssignAcceptorUc } from './assign-acceptor.uc';
import {
  ALIEN,
  as,
  GULNARA,
  LEADER,
  MARAT,
  noText,
  OLEG,
  POLIS,
  PROJECT,
  ProjectUcStand,
  T0,
  T1,
  TEAM,
  VERA,
} from './project-uc.fixture';

let stand: ProjectUcStand;
let uc: AssignAcceptorUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  stand.participants({ [POLIS]: [GULNARA] });
  uc = new AssignAcceptorUc(stand.deps, stand.module);
});

const VALID = {
  projectId: PROJECT,
  acceptorId: GULNARA,
  reason: 'Её слово\nрешает',
};

const assign = (by = LEADER, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

const acceptor = () => stand.repo.restoredOrThrow(PROJECT).acceptorId;

describe('AssignAcceptorUc', () => {
  it('организатор назвал участницу: принимает она; причина, автор и день; соседа спросили о составе и об участниках', async () => {
    stand.seed();

    expect(expectOk(await assign())).toEqual({});

    expect(acceptor()).toBe(GULNARA);
    expect(stand.recorded()).toEqual([
      expect.objectContaining({
        ...{ kind: 'acceptorAssigned', at: T1, by: LEADER },
        ...{ acceptorId: GULNARA, reason: VALID.reason },
        was: { acceptorId: null },
      }),
    ]);
    expect(
      stand.polis.received.map(({ def, input }) => [def.name, input]),
    ).toEqual([
      ['getPolis', { polisId: POLIS }],
      ['getParticipants', { polisId: POLIS }],
    ]);
  });

  it('себя или другого организатора — можно', async () => {
    stand.seed();
    for (const acceptorId of [LEADER, MARAT]) {
      expectOk(await assign(LEADER, { acceptorId }));
      expect(acceptor()).toBe(acceptorId);
    }
  });

  it('снять — и ушедшую; об участниках не спрашивают', async () => {
    stand.seed();
    stand.given((p) => p.assignAcceptor(VALID, LEADER, T0));
    stand.participants({});

    expectOk(await assign(LEADER, { acceptorId: null }));

    expect(acceptor()).toBeUndefined();
    expect(stand.polis.received).toHaveLength(1);
  });

  it('член без группы, руководитель цели, посторонний — PROJECT_ACCEPTOR_NOT_IN_POLIS, и у закрытого дела', async () => {
    stand.seed();
    for (const acceptorId of [OLEG, VERA, ALIEN]) {
      const res = await assign(LEADER, { acceptorId });
      const { payload } = expectErr(res, 'PROJECT_ACCEPTOR_NOT_IN_POLIS');
      expect(payload).toEqual({ acceptorId });
    }
    stand.given((p) => p.stop('так', LEADER, T0));
    expectErr(
      await assign(LEADER, { acceptorId: ALIEN }),
      'PROJECT_ACCEPTOR_NOT_IN_POLIS',
    );
    expectErr(await assign(), 'PROJECT_CLOSED');
    stand.expectNothingWritten();
  });

  it('у проекта управляет его полис: называет его организатор и участника оттуда же', async () => {
    stand.seed('next', { ownPolisId: TEAM });
    stand.team();
    expectErr(await assign(LEADER), 'ACCESS_DENIED');
    expectErr(await assign(VERA), 'PROJECT_ACCEPTOR_NOT_IN_POLIS');
    stand.expectNothingWritten();

    stand.participants({ [TEAM]: [GULNARA] });
    expectOk(await assign(VERA));
    expect(stand.polis.received.at(-1)?.input).toEqual({ polisId: TEAM });
  });

  it('уже принимает — PROJECT_NOTHING_CHANGED', async () => {
    stand.seed();
    stand.given((p) => p.assignAcceptor(VALID, LEADER, T0));
    expectErr(await assign(), 'PROJECT_NOTHING_CHANGED');
    stand.expectNothingWritten();
  });

  it('руководитель цели и сама участница не назовут — отказ права', async () => {
    stand.seed();
    for (const by of [VERA, OLEG, GULNARA]) {
      const { payload } = expectErr(await assign(by), 'ACCESS_DENIED');
      expect(payload).toMatchObject({ rule: 'canOrganize' });
    }
    stand.expectNothingWritten();
  });

  it('причины нет или принимающего не назвали вовсе — отказ ввода', async () => {
    stand.seed();
    const res = await assign(LEADER, { reason: ' ' });
    expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
      noText('reason'),
    ]);
    const { acceptorId: _, ...unsaid } = VALID;
    const missing = await uc.handle(unsaid, as(LEADER), TEST_TRACE);
    const { issues } = expectErr(missing, 'INPUT_VALIDATION').payload;
    expect(issues.map(({ path }) => path)).toEqual(['acceptorId']);
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await assign(LEADER, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('полиса нет или «Полис» не ответил, и об участниках, — его отказ как есть', async () => {
    stand.seed();
    stand.polis.answer(GetParticipantsUcDef, () =>
      CoreErrors.SERVER_INTERNAL.err(),
    );
    expectErr(await assign(), 'SERVER_INTERNAL');
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await assign(), 'POLIS_NOT_FOUND');
    stand.expectNothingWritten();
  });
});
