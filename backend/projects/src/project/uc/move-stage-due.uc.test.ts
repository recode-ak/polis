import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { MoveStageDueUc } from './move-stage-due.uc';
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

let stand: ProjectUcStand;
let uc: MoveStageDueUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new MoveStageDueUc(stand.deps, stand.module);
});

const VALID = {
  projectId: PROJECT,
  stage: 1,
  due: '2027-03-01',
  reason: 'Ждём тексты\nот заказчика',
};

const move = (by = VERA, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('MoveStageDueUc', () => {
  it('ведущий назвал срок: день, причина, автор и день записи', async () => {
    stand.seed();

    expect(expectOk(await move())).toEqual({});

    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.snapshot().records.at(-1)).toMatchObject({
      kind: 'stageDueMoved',
      at: T1,
      by: VERA,
      stage: 1,
      due: VALID.due,
      reason: VALID.reason,
    });
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
    expect(stand.ctx.published).toEqual([]);
  });

  it('null снимает срок; без поля — отказ, а не «снять»', async () => {
    stand.seed();
    expectOk(await move());
    expectOk(await move(VERA, { due: null }));
    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.details().stages[0]).toMatchObject({
      firstDue: VALID.due,
      due: undefined,
    });

    const { due: _, ...without } = VALID;
    const res = await uc.handle(without, as(VERA), TEST_TRACE);
    const { issues } = expectErr(res, 'INPUT_VALIDATION').payload;
    expect(issues).toMatchObject([{ path: 'due' }]);
    expect(issues[0]?.message).toStartWith('Не заполнено: Новый срок');
  });

  it('свой день записи, автор или процент; срока или причины нет — отказ', async () => {
    stand.seed();
    const rejected = [
      ...REJECTED_FIELDS,
      ...['', '2027-02-30', undefined].map((due) => ({
        extra: { due },
        issue: { path: 'due', message: 'Нужен день в виде ГГГГ-ММ-ДД' },
      })),
      { extra: { reason: ' ' }, issue: noText('reason') },
      { extra: { reason: undefined }, issue: noText('reason') },
    ];
    for (const { extra, issue } of rejected) {
      const res = await move(VERA, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await move(VERA, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('член компании, который проект не ведёт, — отказ права', async () => {
    stand.seed();
    const res = await move(OLEG);
    expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
      denyMessage:
        'Это может только руководитель этой компании или ведущий проекта.',
    });
    stand.expectNothingWritten();
  });

  it('стадии нет, она уже принята или срок тот же — отказ', async () => {
    stand.seed('accepted');
    expectErr(await move(VERA, { stage: 2 }), 'PROJECT_STAGE_NOT_FOUND');
    expectErr(await move(), 'PROJECT_STAGE_WRONG_STATE');
    stand.seed();
    expectErr(await move(VERA, { due: null }), 'PROJECT_NOTHING_CHANGED');
    stand.expectNothingWritten();
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    stand.seed();
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await move(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await move(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
