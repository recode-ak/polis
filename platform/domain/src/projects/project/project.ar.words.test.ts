import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import { goalOf, submit } from './goal-tree.fixture';
import type { ProjectAr } from './project.ar';
import {
  create,
  expectUntouched,
  LEADER,
  lastRecord,
  OLEG,
  T0,
  T1,
  T2,
  T3,
  T4,
  VERA,
} from './project.ar.fixture';
import type { WordsField } from './project.state';

// Записи вложенной: 1 — заведена, 2 — начата, 3 — сдана. Что в словах сейчас,
// `was`, говорит операция: она читает события; есть ли такая запись и чья она —
// тоже её дело.

const correct = (
  project: ProjectAr,
  [record, field, was]: readonly [number, WordsField, string | undefined],
  text: string,
  at = T4,
) => project.correctWords({ record, field, was, text }, VERA, at);

const reason = 'Ждём тексты';
const submitted = () => submit(goalOf('Каталог', goalOf('Сайт')));
const back = (project: ProjectAr, words: string, at: number) =>
  expectOk(project.returnGoal({ words, basis: 'own' }, {}, LEADER, at));
const nestedOf = (project: ProjectAr) => project.snapshot().nested;

describe('ProjectAr.correctWords', () => {
  it('новые слова — своим событием, с прежними; в цели — обе редакции', () => {
    const project = submitted();

    expectOk(correct(project, [3, 'ready', 'Макет'], 'Список и карта', T3));
    expect(lastRecord(project)).toEqual({
      kind: 'wordsCorrected',
      no: 4,
      at: T3,
      by: VERA,
      record: 3,
      field: 'ready',
      text: 'Список и карта',
      was: { text: 'Макет' },
    });
    const again = [3, 'ready', 'Список и карта'] as const;
    expectOk(correct(project, again, 'Список, карта, цены', T4));
    expect(lastRecord(project)).toMatchObject({
      no: 5,
      was: { text: 'Список и карта' },
    });

    expect(nestedOf(project)?.submission).toEqual({
      ...{ record: 3, by: VERA, at: T0 },
      ready: {
        text: 'Список, карта, цены',
        at: T4,
        previous: [
          { text: 'Макет', at: T0 },
          { text: 'Список и карта', at: T3 },
        ],
      },
      where: { text: 'figma', at: T0 },
    });
  });

  it('где посмотреть исправляют отдельно от того, что готово', () => {
    const project = submitted();
    expectOk(correct(project, [3, 'where', 'figma'], 'docs/projects.md'));
    const sent = nestedOf(project)?.submission;
    expect(sent?.ready).toEqual({ text: 'Макет', at: T0 });
    expect(sent?.where.text).toBe('docs/projects.md');
  });

  it('слова приёмки: с чьих слов она была, не меняется', () => {
    const project = submitted();
    const said = { words: 'всё понятно', basis: 'customer' } as const;
    expectOk(project.acceptGoal(said, { customer: 'Клиника' }, LEADER, T3));
    const { nested } = project.snapshot();

    expectOk(correct(project, [4, 'words', 'всё понятно'], 'по ошибке'));

    expect(project.snapshot().closed).toEqual({
      ...{ record: 4, by: LEADER, at: T3 },
      words: {
        text: 'по ошибке',
        at: T4,
        previous: [{ text: 'всё понятно', at: T3 }],
      },
    });
    expect(nestedOf(project)).toEqual(nested);
    expect(nested?.acceptance).toEqual({
      ...{ basis: 'customer', customer: 'Клиника' },
    });
  });

  it('прежние сдача и возврат исправляются в истории, новые — нет', () => {
    const project = submitted();
    back(project, 'Нет цен', T1);
    const again = { ready: 'Цены добавлены', where: 'figma' };
    expectOk(project.submitGoal(again, VERA, T2));
    back(project, 'Нет сроков', T3);
    const before = nestedOf(project);

    expectOk(correct(project, [3, 'ready', 'Макет'], 'Черновик'));
    expect(lastRecord(project)).toMatchObject({ record: 3, text: 'Черновик' });
    expectOk(correct(project, [4, 'words', 'Нет цен'], 'Мало'));

    expect(nestedOf(project)).toEqual(before);
    expect(before?.returned?.words).toEqual({ text: 'Нет сроков', at: T3 });
  });

  it('вернуть прежние слова можно: это ещё одна редакция', () => {
    const project = submitted();
    back(project, 'Нет цен', T1);
    expectOk(correct(project, [4, 'words', 'Нет цен'], 'Нет сроков', T2));
    expectOk(correct(project, [4, 'words', 'Нет сроков'], 'Нет цен', T3));
    expect(nestedOf(project)?.returned).toMatchObject({
      times: 1,
      words: {
        text: 'Нет цен',
        previous: [
          { text: 'Нет цен', at: T1 },
          { text: 'Нет сроков', at: T2 },
        ],
      },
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
  ])('причины %s в проекте нет — меняется только история', (_, act) => {
    const project = create();
    act(project);
    const before = project.details();

    expectOk(correct(project, [2, 'reason', reason], 'иначе'));

    expect(project.details()).toEqual(before);
    expect(lastRecord(project)).toMatchObject({ no: 3, was: { text: reason } });
  });

  it('те же слова, что сейчас, — PROJECT_NOTHING_CHANGED', () => {
    const project = submitted();
    const res = correct(project, [3, 'ready', 'Макет'], 'Макет');
    expectErr(res, 'PROJECT_NOTHING_CHANGED');
    expectUntouched(project, 3);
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
