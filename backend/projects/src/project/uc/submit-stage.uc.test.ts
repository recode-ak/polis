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
import { SubmitStageUc } from './submit-stage.uc';

let stand: ProjectUcStand;
let uc: SubmitStageUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new SubmitStageUc(stand.deps, stand.module);
});

const VALID = {
  projectId: PROJECT,
  stage: 1,
  ready: 'Список проектов\nи сам проект',
  where: 'Открыть список:\nhttps://polis.example/projects',
};

const submit = (by = VERA, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('SubmitStageUc', () => {
  it('стадия сдана: что готово, где посмотреть, автор и день; события нет', async () => {
    stand.seed('started');

    expect(expectOk(await submit())).toEqual({});

    const { projectId, stage, ...said } = VALID;
    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.snapshot().records.at(-1)).toMatchObject({
      kind: 'stageSubmitted',
      at: T1,
      by: VERA,
      stage,
      ...said,
    });
    expect(stand.ctx.published).toEqual([]);
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
  });

  it('свой день, автор или процент; не сказано, что готово и где, — отказ', async () => {
    stand.seed('started');
    const rejected = [
      ...REJECTED_FIELDS,
      { extra: { ready: ' ' }, issue: noText('ready') },
      { extra: { where: '' }, issue: noText('where') },
    ];
    for (const { extra, issue } of rejected) {
      const res = await submit(VERA, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await submit(VERA, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('проекта не ведёт — отказ права', async () => {
    stand.seed('started');
    expectErr(await submit(OLEG), 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('стадии нет или она не идёт — отказ', async () => {
    stand.seed('next');
    const missing = await submit(VERA, { stage: 2 });
    expectErr(missing, 'PROJECT_STAGE_NOT_FOUND');
    expectErr(await submit(), 'PROJECT_STAGE_WRONG_STATE');
    stand.expectNothingWritten();
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    stand.seed('started');
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await submit(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await submit(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
