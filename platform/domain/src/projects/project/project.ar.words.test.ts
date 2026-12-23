import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  expectUntouched,
  LEADER,
  lastRecord,
  stageOf,
  submission,
  T1,
  T2,
  T3,
  T4,
  VERA,
  withFirst,
  withStages,
} from './project.ar.fixture';
import type { WordsField } from './project.state';

// Записи стенда withFirst: 1 — проект, 2 и 3 — стадии, 4 — начата,
// 5 — сдана, 6 — принята.

const correct = (
  project: ProjectAr,
  record: number,
  field: WordsField,
  text: string,
  at = T4,
) => project.correctWords({ record, field, text }, VERA, at);

describe('ProjectAr.correctWords', () => {
  it('новые слова — своей записью; прежние рядом, от старых к новым', () => {
    const project = withFirst('submitted');

    expectOk(correct(project, 5, 'ready', 'Список и карта', T3));
    expect(lastRecord(project)).toEqual({
      kind: 'wordsCorrected',
      no: 6,
      at: T3,
      by: VERA,
      record: 5,
      field: 'ready',
      text: 'Список и карта',
    });
    expectOk(correct(project, 5, 'ready', 'Список, карта, цены', T4));

    const said = submission(1);
    expect(stageOf(project, 1)?.submission).toEqual({
      by: VERA,
      at: T2,
      ready: {
        text: 'Список, карта, цены',
        at: T4,
        previous: [
          { text: said.ready, at: T2 },
          { text: 'Список и карта', at: T3 },
        ],
      },
      where: { text: said.where, at: T2 },
    });
    expect(project.pullEvents()).toEqual([]);
  });

  it('где посмотреть исправляют отдельно от того, что готово', () => {
    const project = withFirst('submitted');
    expectOk(correct(project, 5, 'where', 'docs/projects.md'));
    const { ready, where } = stageOf(project, 1)?.submission ?? {};
    expect(ready).toEqual({ text: submission(1).ready, at: T2 });
    expect(where?.text).toBe('docs/projects.md');
  });

  it('слова приёмки: с чьих слов и чьей она была, не меняется', () => {
    const customer = { customer: 'Мастерские' };
    const project = withFirst('accepted', customer, 'customer');
    expectOk(correct(project, 6, 'words', 'принята по ошибке'));
    expect(stageOf(project, 1)?.acceptance).toEqual({
      by: LEADER,
      at: T3,
      words: {
        text: 'принята по ошибке',
        at: T4,
        previous: [{ text: 'всё понятно', at: T3 }],
      },
      basis: 'customer',
      customer: 'Мастерские',
    });

    const own = withFirst('accepted', customer, 'own');
    expectOk(correct(own, 6, 'words', 'со слов Мастерских'));
    const { basis, customer: named } = stageOf(own, 1)?.acceptance ?? {};
    expect([basis, named]).toEqual(['own', undefined]);
  });

  it('причина ушедшей из плана', () => {
    const project = withStages(['Замысел']);
    expectOk(project.removeStage({ stage: 1, reason: 'лишняя' }, VERA, T1));
    expectOk(correct(project, 3, 'reason', 'вошла в «Показ»'));
    expect(project.details().dropped[0]?.reason).toEqual({
      text: 'вошла в «Показ»',
      at: T4,
      previous: [{ text: 'лишняя', at: T1 }],
    });
  });

  it('замечание возврата; прежняя сдача исправляется, новая — нет', () => {
    const project = withFirst('submitted');
    const returned = { stage: 1, words: 'Нет цен' };
    expectOk(project.returnStage(returned, LEADER, T3));
    const again = { ...submission(1), ready: 'Цены добавлены' };
    expectOk(project.submitStage(again, VERA, T3));

    expectOk(correct(project, 6, 'words', 'Нет цен и сроков'));
    expectOk(correct(project, 5, 'ready', 'Черновик'));

    expect(stageOf(project, 1)?.submission?.ready).toEqual({
      text: 'Цены добавлены',
      at: T3,
    });
  });

  it('вернуть прежние слова можно: это ещё одна редакция', () => {
    const project = withFirst('accepted');
    expectOk(correct(project, 6, 'words', 'да', T3));
    expectOk(correct(project, 6, 'words', 'всё понятно', T4));
    expect(stageOf(project, 1)?.acceptance?.words).toMatchObject({
      text: 'всё понятно',
      previous: [{ text: 'всё понятно' }, { text: 'да' }],
    });
  });

  it('те же слова, что сейчас, — PROJECT_NOTHING_CHANGED', () => {
    const project = withFirst('accepted');
    const same = correct(project, 6, 'words', 'всё понятно');
    expectErr(same, 'PROJECT_NOTHING_CHANGED');
    expectUntouched(project, 6);
    expectOk(correct(project, 6, 'words', 'да'));
    const again = correct(project, 6, 'words', 'да');
    expectErr(again, 'PROJECT_NOTHING_CHANGED');
    expectUntouched(project, 7);
  });

  it.each([
    ['у заведения проекта слов нет', 1, 'reason'],
    ['у новой стадии причины нет', 2, 'reason'],
    ['у сдачи нет слов приёмки', 5, 'words'],
    ['исправление исправляют в исходной записи', 7, 'words'],
  ] as const)('%s — PROJECT_WORDS_ABSENT', (_, record, field) => {
    const project = withFirst('accepted');
    expectOk(correct(project, 6, 'words', 'да'));

    const res = correct(project, record, field, 'другое');

    expect(expectErr(res, 'PROJECT_WORDS_ABSENT').payload).toEqual({
      record,
      field,
    });
    expectUntouched(project, 7);
  });

  it('нет такой записи — PROJECT_RECORD_NOT_FOUND', () => {
    const project = withStages([]);
    const res = correct(project, 2, 'reason', 'другое');
    expect(expectErr(res, 'PROJECT_RECORD_NOT_FOUND').payload).toEqual({
      record: 2,
    });
    expectUntouched(project, 1);
  });
});

describe('чья запись', () => {
  it('hasRecord — номера от первого до последнего', () => {
    const project = withFirst('started');
    const known = [0, 1, 4, 5].map((no) => project.hasRecord(no));
    expect(known).toEqual([false, true, true, false]);
  });

  it('isRecordedBy — автор этой записи, а не любой другой', () => {
    const project = withFirst('accepted');
    expect(project.isRecordedBy(6, LEADER)).toBe(true);
    expect(project.isRecordedBy(6, VERA)).toBe(false);
    expect(project.isRecordedBy(5, VERA)).toBe(true);
    expect(project.isRecordedBy(9, VERA)).toBe(false);
  });
});
