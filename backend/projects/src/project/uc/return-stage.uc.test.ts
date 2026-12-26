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
  T1,
  VERA,
} from './project-uc.fixture';
import { ReturnStageUc } from './return-stage.uc';

let stand: ProjectUcStand;
let uc: ReturnStageUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new ReturnStageUc(stand.deps, stand.module);
});

const VALID = {
  projectId: PROJECT,
  stage: 1,
  words: 'Нет цен.\nДобавьте',
};

const giveBack = (by = LEADER, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('ReturnStageUc', () => {
  it('руководитель компании вернул: замечание, автор и день; стадия снова идёт', async () => {
    stand.seed('submitted');

    expect(expectOk(await giveBack())).toEqual({});

    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(stand.recorded().at(-1)).toMatchObject({
      kind: 'stageReturned',
      at: T1,
      by: LEADER,
      stage: 1,
      words: VALID.words,
    });
    expect(project.details().stages[0]?.state).toBe('started');
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
    expect(stand.ctx.published.map(({ name }) => name)).toEqual([
      'projects.project.stageReturned',
    ]);
  });

  it('замечания нет — отказ', async () => {
    stand.seed('submitted');
    const rejected = [
      { extra: { words: ' ' }, issue: noText('words') },
      { extra: { words: undefined }, issue: noText('words') },
    ];
    for (const { extra, issue } of rejected) {
      const res = await giveBack(LEADER, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await giveBack(LEADER, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('руководитель проекта сам не вернёт — отказ права', async () => {
    stand.seed('submitted');
    const res = await giveBack(VERA);
    expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
      denyMessage:
        'Завести дело может организатор полиса, где оно будет стоять, остальное — организатор полиса, который управляет делом. У заведённого проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта; организатор полиса уровнем выше входит в него сам, enterPolis.',
    });
    stand.expectNothingWritten();
  });

  it('стадии нет или она уже принята — отказ', async () => {
    stand.seed('accepted');
    expectErr(await giveBack(LEADER, { stage: 2 }), 'PROJECT_STAGE_NOT_FOUND');
    expectErr(await giveBack(), 'PROJECT_STAGE_WRONG_STATE');
    stand.expectNothingWritten();
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    stand.seed('submitted');
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await giveBack(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await giveBack(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
