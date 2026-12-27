import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { AssignManagerUc } from './assign-manager.uc';
import {
  ALIEN,
  as,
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
let uc: AssignManagerUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new AssignManagerUc(stand.deps, stand.module);
});

const VALID = {
  projectId: PROJECT,
  managerId: OLEG,
  reason: 'Вера уходит\nв отпуск',
};

const assign = (by = LEADER, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('AssignManagerUc', () => {
  it('руководитель компании сменил: ведёт новый; причина, автор и день', async () => {
    stand.seed();

    expect(expectOk(await assign())).toEqual({});

    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.details().managerId).toBe(OLEG);
    expect(stand.recorded().at(-1)).toMatchObject({
      kind: 'managerAssigned',
      at: T1,
      by: LEADER,
      managerId: OLEG,
      reason: VALID.reason,
    });
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
    expect(stand.ctx.published.map(({ name }) => name)).toEqual([
      'projects.project.managerAssigned',
    ]);
  });

  it('руководителя проекта, который вышел, меняют так же', async () => {
    stand.seed();
    stand.members(LEADER, OLEG);
    expectOk(await assign());
  });

  it('ввод не того вида — отказ', async () => {
    stand.seed();
    const rejected = [
      { extra: { reason: ' ' }, issue: noText('reason') },
      { extra: { reason: undefined }, issue: noText('reason') },
    ];
    for (const { extra, issue } of rejected) {
      const res = await assign(LEADER, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await assign(LEADER, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('руководитель проекта сам себя не сменит — отказ права', async () => {
    stand.seed();
    const res = await assign(VERA);
    expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
      denyMessage: expect.stringContaining('организатор полиса, который'),
    });
    stand.expectNothingWritten();
  });

  it('у проекта свой полис — PROJECT_HAS_OWN_POLIS, кого бы ни назвали; организатору компании — отказ права', async () => {
    stand.seed('next', { ownPolisId: TEAM });
    stand.team();
    for (const managerId of [OLEG, MARAT]) {
      const res = await assign(VERA, { managerId });
      const { payload } = expectErr(res, 'PROJECT_HAS_OWN_POLIS');
      expect(payload).toEqual({ ownPolisId: TEAM });
    }
    expectErr(await assign(LEADER), 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('новый — не член компании — PROJECT_MANAGER_NOT_MEMBER', async () => {
    stand.seed();
    const res = await assign(LEADER, { managerId: ALIEN });
    expect(expectErr(res, 'PROJECT_MANAGER_NOT_MEMBER').payload).toEqual({
      managerId: ALIEN,
    });
    stand.expectNothingWritten();
  });

  it('уже ведёт — PROJECT_NOTHING_CHANGED', async () => {
    stand.seed();
    const res = await assign(LEADER, { managerId: VERA });
    expectErr(res, 'PROJECT_NOTHING_CHANGED');
    stand.expectNothingWritten();
  });

  it('проект закрыт — PROJECT_CLOSED', async () => {
    stand.seed();
    stand.given((p) => p.stop('так', LEADER, T0));
    const { payload } = expectErr(await assign(), 'PROJECT_CLOSED');
    expect(payload).toEqual({ state: 'stopped' });
    stand.expectNothingWritten();
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    stand.seed();
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await assign(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await assign(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
