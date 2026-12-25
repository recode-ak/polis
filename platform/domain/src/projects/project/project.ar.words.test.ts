import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  create,
  expectUntouched,
  LEADER,
  lastRecord,
  OLEG,
  stageInput,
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

// Записи стенда withFirst: 1 — проект, 2 и 3 — стадии, 4 — начата, 5 — сдана,
// 6 — принята. Что в словах сейчас, `was`, говорит операция: она читает
// события; есть ли такая запись и чья она — тоже её дело.

const correct = (
  project: ProjectAr,
  [record, field, was]: readonly [number, WordsField, string | undefined],
  text: string,
  at = T4,
) => project.correctWords({ record, field, was, text }, VERA, at);

const reason = 'Ждём тексты';
const { ready, where } = submission(1);

describe('ProjectAr.correctWords', () => {
  it('новые слова — своим событием, с прежними; в проекте — обе редакции', () => {
    const project = withFirst('submitted');

    expectOk(correct(project, [5, 'ready', ready], 'Список и карта', T3));
    expect(lastRecord(project)).toEqual({
      kind: 'wordsCorrected',
      no: 6,
      at: T3,
      by: VERA,
      record: 5,
      field: 'ready',
      text: 'Список и карта',
      was: { text: ready },
    });
    const again = [5, 'ready', 'Список и карта'] as const;
    expectOk(correct(project, again, 'Список, карта, цены', T4));
    expect(lastRecord(project)).toMatchObject({
      no: 7,
      was: { text: 'Список и карта' },
    });

    expect(stageOf(project, 1)?.submission).toEqual({
      by: VERA,
      at: T2,
      ready: {
        text: 'Список, карта, цены',
        at: T4,
        previous: [
          { text: ready, at: T2 },
          { text: 'Список и карта', at: T3 },
        ],
      },
      where: { text: where, at: T2 },
    });
  });

  it('где посмотреть исправляют отдельно от того, что готово', () => {
    const project = withFirst('submitted');
    expectOk(correct(project, [5, 'where', where], 'docs/projects.md'));
    const sent = stageOf(project, 1)?.submission;
    expect(sent?.ready).toEqual({ text: ready, at: T2 });
    expect(sent?.where.text).toBe('docs/projects.md');
  });

  it('слова приёмки: с чьих слов и чьей она была, не меняется', () => {
    const customer = { customer: 'Мастерские' };
    const words = [6, 'words', 'всё понятно'] as const;
    const project = withFirst('accepted', customer, 'customer');
    expectOk(correct(project, words, 'принята по ошибке'));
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
    expectOk(correct(own, words, 'со слов Мастерских'));
    const { basis, customer: named } = stageOf(own, 1)?.acceptance ?? {};
    expect([basis, named]).toEqual(['own', undefined]);
  });

  it('причина ушедшей из плана — и убранной, и разделённой', () => {
    const project = withStages(['Замысел', 'Показ']);
    expectOk(project.removeStage({ stage: 1, reason: 'лишняя' }, VERA, T1));
    const parts = [stageInput('Макет'), stageInput('Запуск')];
    expectOk(project.splitStage({ stage: 2, parts, reason }, VERA, T2));

    expectOk(correct(project, [4, 'reason', 'лишняя'], 'вошла в «Показ»'));
    expectOk(correct(project, [5, 'reason', reason], 'велика'));

    expect(project.details().dropped.map((stage) => stage.reason)).toEqual([
      {
        text: 'вошла в «Показ»',
        at: T4,
        previous: [{ text: 'лишняя', at: T1 }],
      },
      { text: 'велика', at: T4, previous: [{ text: reason, at: T2 }] },
    ]);
  });

  it('слова возврата у стадии, которая потом ушла из плана', () => {
    const project = withFirst('submitted');
    expectOk(project.returnStage({ stage: 1, words: 'Нет цен' }, LEADER, T3));
    expectOk(project.removeStage({ stage: 1, reason }, VERA, T3));

    expectOk(correct(project, [6, 'words', 'Нет цен'], 'Нет сроков'));

    const [gone] = project.details().dropped;
    expect(gone?.returned?.words.text).toBe('Нет сроков');
    expect(gone?.reason).toEqual({ text: reason, at: T3 });
  });

  it('прежняя сдача исправляется в истории, новая — нет', () => {
    const project = withFirst('submitted');
    const returned = { stage: 1, words: 'Нет цен' };
    expectOk(project.returnStage(returned, LEADER, T3));
    const again = { ...submission(1), ready: 'Цены добавлены' };
    expectOk(project.submitStage(again, VERA, T3));

    expectOk(correct(project, [5, 'ready', ready], 'Черновик'));

    expect(lastRecord(project)).toMatchObject({ record: 5, text: 'Черновик' });
    expect(stageOf(project, 1)?.submission?.ready).toEqual({
      text: 'Цены добавлены',
      at: T3,
    });
  });

  it('вернуть прежние слова можно: это ещё одна редакция', () => {
    const project = withFirst('accepted');
    expectOk(correct(project, [6, 'words', 'всё понятно'], 'да', T3));
    expectOk(correct(project, [6, 'words', 'да'], 'всё понятно', T4));
    expect(stageOf(project, 1)?.acceptance?.words).toMatchObject({
      text: 'всё понятно',
      previous: [{ text: 'всё понятно' }, { text: 'да' }],
    });
  });

  it.each<[string, (project: ProjectAr) => unknown]>([
    [
      'правки проекта',
      (p) => p.changeDetails({ name: 'polis', reason }, LEADER, T3),
    ],
    [
      'смены руководителя проекта',
      (p) => p.assignManager({ managerId: OLEG, reason }, LEADER, T3),
    ],
    [
      'правки стадии',
      (p) => p.changeStage({ stage: 1, name: 'Суть', reason }, VERA, T3),
    ],
    [
      'переноса срока',
      (p) => p.moveStageDue({ stage: 1, due: '2027-03-01', reason }, VERA, T3),
    ],
  ])('причины %s в проекте нет — меняется только история', (_, act) => {
    const project = withStages(['Замысел', 'Показ']);
    act(project);
    const before = project.details();

    expectOk(correct(project, [4, 'reason', reason], 'иначе'));

    expect(project.details()).toEqual(before);
    expect(lastRecord(project)).toMatchObject({ no: 5, was: { text: reason } });
  });

  it('те же слова, что сейчас, — PROJECT_NOTHING_CHANGED', () => {
    const project = withFirst('accepted');
    const words = [6, 'words', 'всё понятно'] as const;
    expectErr(
      correct(project, words, 'всё понятно'),
      'PROJECT_NOTHING_CHANGED',
    );
    expectUntouched(project, 6);
  });

  it('слов у записи нет — PROJECT_WORDS_ABSENT', () => {
    const project = create();
    const res = correct(project, [1, 'reason', undefined], 'другое');
    expect(expectErr(res, 'PROJECT_WORDS_ABSENT').payload).toEqual({
      record: 1,
      field: 'reason',
    });
    expectUntouched(project, 1);
  });
});
