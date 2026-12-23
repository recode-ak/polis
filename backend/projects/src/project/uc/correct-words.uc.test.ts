import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { CorrectWordsUc } from './correct-words.uc';
import {
  as,
  LEADER,
  noText,
  OLEG,
  PROJECT,
  ProjectUcStand,
  REJECTED_FIELDS,
  T0,
  T1,
  VERA,
} from './project-uc.fixture';

let stand: ProjectUcStand;
let uc: CorrectWordsUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new CorrectWordsUc(stand.deps, stand.module);
});

/** Запись 4 — сдача Веры, 5 — приёмка Нурболата. */
const VALID = {
  projectId: PROJECT,
  record: 4,
  field: 'ready',
  text: 'Текст\nи цены',
};

const correct = (by = VERA, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('CorrectWordsUc', () => {
  it('автор исправил сдачу: новой записью, день — часы; «Полис» не спрошен', async () => {
    stand.seed('accepted');

    expect(expectOk(await correct())).toEqual({});

    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.snapshot().records.at(-1)).toMatchObject({
      kind: 'wordsCorrected',
      at: T1,
      by: VERA,
      record: 4,
      field: 'ready',
      text: VALID.text,
    });
    expect(project.details().stages[0]?.submission?.ready).toEqual({
      text: VALID.text,
      at: T1,
      previous: [{ text: 'Текст готов', at: T0 }],
    });
    expect(stand.polis.received).toEqual([]);
    expect(stand.ctx.published).toEqual([]);
  });

  it('руководитель, не ведущий, исправил свою приёмку: автор записи — он', async () => {
    stand.seed('accepted');

    const own = { record: 5, field: 'words', text: 'да, принято' };
    expectOk(await correct(LEADER, own));

    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.snapshot().records.at(-1)).toMatchObject({
      kind: 'wordsCorrected',
      by: LEADER,
      record: 5,
    });
  });

  it('вышедший из компании свои слова исправит', async () => {
    stand.seed('submitted');
    stand.members(LEADER, OLEG);
    expectOk(await correct());
  });

  it('чужие слова — отказ права, даже руководителю', async () => {
    stand.seed('accepted');
    const others = [
      await correct(LEADER),
      await correct(VERA, { record: 5, field: 'words' }),
    ];
    for (const res of others) {
      expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
        denyMessage: 'Исправить можно только свои слова.',
      });
    }
    stand.expectNothingWritten();
  });

  it('свой день, автор или процент; пустой текст — отказ', async () => {
    stand.seed('submitted');
    const rejected = [
      ...REJECTED_FIELDS,
      { extra: { text: ' ' }, issue: noText('text') },
      { extra: { text: undefined }, issue: noText('text') },
    ];
    for (const { extra, issue } of rejected) {
      const res = await correct(VERA, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('каких слов у записей не бывает или не сказано, какие, — отказ по-русски', async () => {
    stand.seed('submitted');
    const other = await correct(VERA, { field: 'name' });
    expect(expectErr(other, 'INPUT_VALIDATION').payload.issues).toEqual([
      {
        path: 'field',
        message: 'Нужно одно из: reason, ready, where, words',
      },
    ]);
    const { field: _, ...unsaid } = VALID;
    const missing = await uc.handle(unsaid, as(VERA), TEST_TRACE);
    expect(expectErr(missing, 'INPUT_VALIDATION').payload.issues).toEqual([
      {
        path: 'field',
        message:
          'Не заполнено: Какие слова записи: причина, что готово, где посмотреть, слова приёмки или возврата',
      },
    ]);
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await correct(VERA, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('нет такой записи — PROJECT_RECORD_NOT_FOUND, а не «чужое»', async () => {
    stand.seed('submitted');
    const res = await correct(VERA, { record: 9 });
    expect(expectErr(res, 'PROJECT_RECORD_NOT_FOUND').payload).toEqual({
      record: 9,
    });
    stand.expectNothingWritten();
  });

  it('у записи нет таких слов или они те же — отказ', async () => {
    stand.seed('submitted');
    const absent = await correct(VERA, { field: 'reason' });
    expectErr(absent, 'PROJECT_WORDS_ABSENT');
    const same = await correct(VERA, { text: 'Текст готов' });
    expectErr(same, 'PROJECT_NOTHING_CHANGED');
    stand.expectNothingWritten();
  });
});
