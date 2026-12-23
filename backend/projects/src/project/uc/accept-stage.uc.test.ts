import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { AcceptStageUc } from './accept-stage.uc';
import {
  as,
  LEADER,
  noField,
  noText,
  POLIS,
  PROJECT,
  ProjectUcStand,
  REJECTED_FIELDS,
  T1,
  VERA,
} from './project-uc.fixture';

let stand: ProjectUcStand;
let uc: AcceptStageUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new AcceptStageUc(stand.deps, stand.module);
});

const VALID = {
  projectId: PROJECT,
  stage: 1,
  words: 'Всё понятно.\nДелаем дальше',
  basis: 'own',
};

const BASIS =
  'Как приняли: customer — со слов заказчика, own — проверили сами. Говорит принявший, система не проверяет';

const accept = (by = LEADER, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('AcceptStageUc', () => {
  it('принята со слов заказчика: слова, автор и день; событие', async () => {
    stand.seed('submitted', { customer: 'Мастерские' });

    const said = { basis: 'customer' };
    expect(expectOk(await accept(LEADER, said))).toEqual({});

    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.snapshot().records.at(-1)).toMatchObject({
      kind: 'stageAccepted',
      at: T1,
      by: LEADER,
      stage: 1,
      words: VALID.words,
      customer: 'Мастерские',
    });
    expect(stand.ctx.published.map(({ name }) => name)).toEqual([
      'projects.project.stageAccepted',
    ]);
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
  });

  it('заказчик есть, а проверили сами — в записи его нет', async () => {
    stand.seed('submitted', { customer: 'Мастерские' });

    expectOk(await accept());

    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.details().stages[0]?.acceptance).toMatchObject({
      basis: 'own',
      customer: undefined,
    });
  });

  it('со слов заказчика, которого нет, — PROJECT_CUSTOMER_ABSENT', async () => {
    stand.seed('submitted');
    const res = await accept(LEADER, { basis: 'customer' });
    expectErr(res, 'PROJECT_CUSTOMER_ABSENT');
    stand.expectNothingWritten();
  });

  it('как приняли, не сказано или сказано иначе — отказ ввода', async () => {
    stand.seed('submitted', { customer: 'Мастерские' });
    const { basis: _, ...unsaid } = VALID;
    const missing = await uc.handle(unsaid, as(LEADER), TEST_TRACE);
    expect(expectErr(missing, 'INPUT_VALIDATION').payload.issues).toEqual([
      { path: 'basis', message: `Не заполнено: ${BASIS}` },
    ]);
    for (const basis of ['leader', '', null]) {
      const res = await accept(LEADER, { basis });
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        { path: 'basis', message: 'Нужно одно из: customer, own' },
      ]);
    }
    stand.expectNothingWritten();
  });

  it('свой день, автор, заказчик или процент; слов нет — отказ', async () => {
    stand.seed('submitted');
    const rejected = [
      ...REJECTED_FIELDS,
      noField('customer'),
      { extra: { words: ' ' }, issue: noText('words') },
    ];
    for (const { extra, issue } of rejected) {
      const res = await accept(LEADER, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await accept(LEADER, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('ведущий свою стадию не примет — отказ права', async () => {
    stand.seed('submitted');
    const res = await accept(VERA);
    expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
      denyMessage: 'Это может только руководитель этой компании.',
    });
    stand.expectNothingWritten();
  });

  it('стадии нет или она уже принята — отказ', async () => {
    stand.seed('accepted');
    const missing = await accept(LEADER, { stage: 2 });
    expectErr(missing, 'PROJECT_STAGE_NOT_FOUND');
    expectErr(await accept(), 'PROJECT_STAGE_WRONG_STATE');
    stand.expectNothingWritten();
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    stand.seed('submitted');
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await accept(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await accept(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
