import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import {
  as,
  OLEG,
  POLIS,
  PROJECT,
  ProjectUcStand,
  REJECTED_FIELDS,
  T1,
  VERA,
} from './project-uc.fixture';
import { StartStageUc } from './start-stage.uc';

let stand: ProjectUcStand;
let uc: StartStageUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new StartStageUc(stand.deps, stand.module);
});

const start = (by = VERA, input: object = {}) =>
  uc.handle({ projectId: PROJECT, stage: 1, ...input }, as(by), TEST_TRACE);

describe('StartStageUc', () => {
  it('стадия идёт: автор — вызывающий, день — часы; «Полис» спрошен один раз', async () => {
    stand.seed();

    expect(expectOk(await start())).toEqual({});

    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.snapshot().records.at(-1)).toMatchObject({
      kind: 'stageStarted',
      at: T1,
      by: VERA,
      stage: 1,
    });
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
  });

  it('свой день, автор или процент — отказ', async () => {
    stand.seed();
    for (const { extra, issue } of REJECTED_FIELDS) {
      const res = await start(VERA, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await start(VERA, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('проекта не ведёт — отказ права', async () => {
    stand.seed();
    expectErr(await start(OLEG), 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('стадии нет или она уже идёт — отказ', async () => {
    stand.seed('started');
    const missing = await start(VERA, { stage: 2 });
    expectErr(missing, 'PROJECT_STAGE_NOT_FOUND');
    expectErr(await start(), 'PROJECT_STAGE_WRONG_STATE');
    stand.expectNothingWritten();
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    stand.seed();
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await start(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await start(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
