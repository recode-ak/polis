import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import {
  as,
  noField,
  noText,
  OLEG,
  POLIS,
  PROJECT,
  ProjectUcStand,
  REJECTED_FIELDS,
  T1,
  VERA,
} from './project-uc.fixture';
import { SplitStageUc } from './split-stage.uc';

let stand: ProjectUcStand;
let uc: SplitStageUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new SplitStageUc(stand.deps, stand.module);
});

const part = (name: string) => ({
  name,
  result: 'Готово',
  check: 'Открыть',
});

const VALID = {
  projectId: PROJECT,
  stage: 1,
  parts: [part('Макет'), part('Запуск')],
  reason: 'Показать раньше',
};

const split = (by = VERA, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('SplitStageUc', () => {
  it('ведущий разделил: номера частей в ответе, причина, автор и день', async () => {
    stand.seed();

    expect(expectOk(await split())).toEqual({ stages: [2, 3] });

    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.snapshot().records.slice(-3)).toMatchObject([
      { kind: 'stageSplit', at: T1, by: VERA, stage: 1, reason: VALID.reason },
      { kind: 'stageAdded', at: T1, by: VERA, stage: 2, ...part('Макет') },
      { kind: 'stageAdded', at: T1, by: VERA, stage: 3, ...part('Запуск') },
    ]);
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
    expect(stand.ctx.published).toEqual([]);
  });

  it('срок у части, одна часть, пустые тексты, причины нет — отказ', async () => {
    stand.seed();
    const rejected = [
      ...REJECTED_FIELDS,
      ...['due', 'before', 'splitFrom'].map((field) => ({
        extra: { parts: [part('Макет'), { ...part('Запуск'), [field]: 1 }] },
        issue: noField(`parts.1.${field}`).issue,
      })),
      ...[[], [part('Макет')], 'Макет'].map((parts) => ({
        extra: { parts },
        issue: { path: 'parts', message: 'Нужны хотя бы две части' },
      })),
      {
        extra: { parts: [part(' '), part('Запуск')] },
        issue: noText('parts.0.name'),
      },
      { extra: { reason: ' ' }, issue: noText('reason') },
      { extra: { reason: undefined }, issue: noText('reason') },
    ];
    for (const { extra, issue } of rejected) {
      const res = await split(VERA, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await split(VERA, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('член компании, который проект не ведёт, — отказ права', async () => {
    stand.seed();
    const res = await split(OLEG);
    expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
      denyMessage:
        'Это может только руководитель этой компании или ведущий проекта.',
    });
    stand.expectNothingWritten();
  });

  it('стадии нет или она уже принята — отказ', async () => {
    stand.seed('accepted');
    expectErr(await split(VERA, { stage: 2 }), 'PROJECT_STAGE_NOT_FOUND');
    expectErr(await split(), 'PROJECT_STAGE_WRONG_STATE');
    stand.expectNothingWritten();
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    stand.seed();
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await split(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await split(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
