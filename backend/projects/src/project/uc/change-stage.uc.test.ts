import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { ChangeStageUc } from './change-stage.uc';
import {
  as,
  noField,
  noText,
  OLEG,
  oneLine,
  POLIS,
  PROJECT,
  ProjectUcStand,
  REJECTED_FIELDS,
  T1,
  VERA,
} from './project-uc.fixture';

let stand: ProjectUcStand;
let uc: ChangeStageUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new ChangeStageUc(stand.deps, stand.module);
});

const VALID = {
  projectId: PROJECT,
  stage: 1,
  result: 'Текст\nи цены',
  reason: 'Попросили цены',
};

const change = (by = VERA, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('ChangeStageUc', () => {
  it('ведущий изменил обещанное: новое, причина, автор и день', async () => {
    stand.seed();

    expect(expectOk(await change())).toEqual({});

    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.snapshot().records.at(-1)).toMatchObject({
      kind: 'stageChanged',
      at: T1,
      by: VERA,
      stage: 1,
      result: VALID.result,
      reason: VALID.reason,
    });
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
    expect(stand.ctx.published).toEqual([]);
  });

  it('свой день, автор, процент или срок; причины нет, текст пуст — отказ', async () => {
    stand.seed();
    const rejected = [
      ...REJECTED_FIELDS,
      noField('due'),
      { extra: { reason: ' ' }, issue: noText('reason') },
      { extra: { reason: undefined }, issue: noText('reason') },
      { extra: { name: ' ' }, issue: noText('name') },
      { extra: { name: 'раз\nдва' }, issue: oneLine('name') },
      { extra: { check: ' ' }, issue: noText('check') },
    ];
    for (const { extra, issue } of rejected) {
      const res = await change(VERA, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await change(VERA, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('член компании, который проект не ведёт, — отказ права', async () => {
    stand.seed();
    const res = await change(OLEG);
    expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
      denyMessage:
        'Это может только руководитель этой компании или ведущий проекта.',
    });
    stand.expectNothingWritten();
  });

  it('стадии нет, она уже принята или менять нечего — отказ', async () => {
    stand.seed('accepted');
    expectErr(await change(VERA, { stage: 2 }), 'PROJECT_STAGE_NOT_FOUND');
    expectErr(await change(), 'PROJECT_STAGE_WRONG_STATE');
    stand.seed();
    const same = await change(VERA, { result: 'Текст' });
    expectErr(same, 'PROJECT_NOTHING_CHANGED');
    stand.expectNothingWritten();
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    stand.seed();
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await change(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await change(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
