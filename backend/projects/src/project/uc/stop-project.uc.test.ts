import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import {
  as,
  LEADER,
  noText,
  POLIS,
  PROJECT,
  ProjectUcStand,
  REJECTED_FIELDS,
  T0,
  T1,
  VERA,
} from './project-uc.fixture';
import { StopProjectUc } from './stop-project.uc';

let stand: ProjectUcStand;
let uc: StopProjectUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new StopProjectUc(stand.deps, stand.module);
});

const VALID = { projectId: PROJECT, reason: 'Заказчик\nпередумал' };

const stop = (by = LEADER, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('StopProjectUc', () => {
  it('руководитель остановил: причина, автор, день и событие', async () => {
    stand.seed('submitted');

    expect(expectOk(await stop())).toEqual({});

    const { state, closed } = stand.repo.restoredOrThrow(PROJECT).details();
    expect(state).toBe('stopped');
    expect(closed).toEqual({
      by: LEADER,
      at: T1,
      reason: { text: VALID.reason, at: T1 },
    });
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
    expect(stand.ctx.published).toMatchObject([
      { name: 'projects.project.stopped', payload: { projectId: PROJECT } },
    ]);
  });

  it('свой день, автор или процент; ввод не того вида — отказ', async () => {
    stand.seed();
    const rejected = [
      ...REJECTED_FIELDS,
      { extra: { reason: ' ' }, issue: noText('reason') },
      { extra: { reason: undefined }, issue: noText('reason') },
    ];
    for (const { extra, issue } of rejected) {
      const res = await stop(LEADER, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await stop(LEADER, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('ведущий сам не остановит — отказ права', async () => {
    stand.seed();
    const res = await stop(VERA);
    expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
      denyMessage: 'Это может только руководитель этой компании.',
    });
    stand.expectNothingWritten();
  });

  it('проект закрыт — PROJECT_CLOSED', async () => {
    stand.seed();
    stand.given((p) => p.stop('так', LEADER, T0));
    const { payload } = expectErr(await stop(), 'PROJECT_CLOSED');
    expect(payload).toEqual({ state: 'stopped' });
    stand.expectNothingWritten();
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    stand.seed();
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await stop(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await stop(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
