import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import {
  as,
  noText,
  OLEG,
  POLIS,
  PROJECT,
  ProjectUcStand,
  REJECTED_FIELDS,
  T1,
  VERA,
} from './project-uc.fixture';
import { RemoveStageUc } from './remove-stage.uc';

let stand: ProjectUcStand;
let uc: RemoveStageUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new RemoveStageUc(stand.deps, stand.module);
});

const VALID = {
  projectId: PROJECT,
  stage: 1,
  reason: 'Заказчику не нужна',
};

const remove = (by = VERA, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('RemoveStageUc', () => {
  it('ведущий убрал: причина, автор и день; в плане её нет', async () => {
    stand.seed();

    expect(expectOk(await remove())).toEqual({});

    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.snapshot().records.at(-1)).toMatchObject({
      kind: 'stageRemoved',
      at: T1,
      by: VERA,
      stage: 1,
      reason: VALID.reason,
    });
    expect(project.details().stages).toEqual([]);
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
    expect(stand.ctx.published).toEqual([]);
  });

  it('свой день, автор или процент; причины нет — отказ', async () => {
    stand.seed();
    const rejected = [
      ...REJECTED_FIELDS,
      { extra: { reason: ' ' }, issue: noText('reason') },
      { extra: { reason: undefined }, issue: noText('reason') },
    ];
    for (const { extra, issue } of rejected) {
      const res = await remove(VERA, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await remove(VERA, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('член компании, который проект не ведёт, — отказ права', async () => {
    stand.seed();
    const res = await remove(OLEG);
    expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
      denyMessage:
        'Это может только руководитель этой компании или ведущий проекта.',
    });
    stand.expectNothingWritten();
  });

  it('стадии нет или она уже принята — отказ', async () => {
    stand.seed('accepted');
    expectErr(await remove(VERA, { stage: 2 }), 'PROJECT_STAGE_NOT_FOUND');
    expectErr(await remove(), 'PROJECT_STAGE_WRONG_STATE');
    stand.expectNothingWritten();
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    stand.seed();
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await remove(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await remove(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
