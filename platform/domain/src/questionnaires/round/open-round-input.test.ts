import { describe, expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import * as v from 'valibot';
import {
  byMentor,
  byStudent,
  choice,
  MENTOR,
  type OpenInput,
  roundInput,
  STUDENT,
  words,
} from './round.fixture';
import { OpenRoundInput } from './round.state';

const issuesOf = (input: unknown): string[] =>
  (v.safeParse(OpenRoundInput, input).issues ?? []).map(
    ({ message }) => message,
  );
const withAsked = (...asked: unknown[]) => ({ ...roundInput, asked });
type Sheets = OpenInput['sheets'];
/** Круг из одного листа с этими частями; отвечает студент. */
const withParts = (...parts: unknown[]) => ({
  ...roundInput,
  sheets: [{ code: 'student', parts }] as unknown as Sheets,
  asked: [byStudent],
});
const withQuestions = (...questions: unknown[]) =>
  withParts({ code: 'me', about: 'self', questions });

describe('вход openRound', () => {
  it('годный проходит; лист из трёх видов частей — тоже', () => {
    expect(issuesOf(roundInput)).toEqual([]);
  });

  it.each([
    ['pick', { pick: true }],
    ['canAdd', { canAdd: { as: { code: 'a', label: 'а' } } }],
  ])('часть с ещё не построенным %s — отказ', (name, field) => {
    const part = { code: 'me', about: 'self', questions: [words], ...field };
    expect(issuesOf(withParts(part)).join()).toContain(name);
  });

  it.each([
    ['required', { required: true }],
    ['min', { min: 1 }],
    ['max', { max: 2 }],
    ['showIf', { showIf: [{ question: 'case', options: ['always'] }] }],
  ])('вопрос с ещё не построенным %s — отказ', (name, field) => {
    const text = issuesOf(withQuestions(words, { ...choice, ...field })).join();
    expect(text).toContain('Ещё не работает');
    expect(text).toContain(name);
  });

  it('clarify, wordsOf и expiresAt — тоже отказ', () => {
    const option = { code: 'a', label: 'А', clarify: true };
    const clarified = withQuestions({ ...choice, options: [option] });
    expect(issuesOf(clarified).join()).toContain('clarify');
    const wordsOf = { name: 'Гульнара' };
    const said = withAsked(byMentor, { ...byStudent, wordsOf });
    expect(issuesOf(said).join()).toContain('wordsOf');
    expect(issuesOf({ ...roundInput, expiresAt: 1 }).join()).toContain(
      'expiresAt',
    );
  });

  it.each([
    ['листов нет', { ...roundInput, sheets: [] }],
    [
      'листы с одним кодом',
      { ...roundInput, sheets: [...roundInput.sheets, roundInput.sheets[0]] },
    ],
    ['частей нет', withParts()],
    [
      'части с одним кодом',
      withParts(
        { code: 'me', about: 'self', questions: [words] },
        { code: 'me', about: 'occasion', questions: [words] },
      ),
    ],
    ['вопросов нет', withQuestions()],
    ['вопросы с одним кодом', withQuestions(words, words)],
    ['выбор без вариантов', withQuestions({ ...choice, options: [] })],
    ['выбор без options', withQuestions({ ...words, kind: 'choice' })],
    ['слова с вариантами', withQuestions({ ...choice, kind: 'words' })],
    [
      'варианты с одним кодом',
      withQuestions({
        ...choice,
        options: [
          { code: 'a', label: 'А' },
          { code: 'a', label: 'Б' },
        ],
      }),
    ],
    ['спрошенных нет', withAsked()],
    [
      'две строки с одним askedId',
      withAsked(byMentor, { ...byStudent, askedId: byMentor.askedId }),
    ],
    ['листа нет', withAsked({ ...byStudent, sheet: 'other' })],
    [
      'люди у части не о людях',
      withAsked({ ...byMentor, people: { week: byMentor.people?.students } }),
    ],
    [
      'люди у части чужого листа',
      withAsked({ ...byStudent, people: byMentor.people }),
    ],
    [
      'человек в части дважды',
      withAsked({
        ...byMentor,
        people: {
          students: [
            { personId: STUDENT, as: { code: 'a', label: 'а' } },
            { personId: STUDENT, as: { code: 'b', label: 'б' } },
          ],
        },
      }),
    ],
    ['незнакомое поле', { ...roundInput, extra: 1 }],
  ])('%s — отказ', (_name, input) => {
    expect(issuesOf(input)).not.toEqual([]);
  });

  it.each(['projects.acceptGoal', 'projects.reworkGoal'])(
    'вид задачи %s занят приёмкой',
    (kind) => {
      const task = { ...byStudent.task, kind };
      expect(issuesOf(withAsked({ ...byStudent, task }))).toHaveLength(1);
    },
  );

  it('спрошенных — до 30', () => {
    const many = (count: number) =>
      withAsked(
        ...Array.from({ length: count }, (_, i) => ({
          ...{ ...byStudent, personId: MENTOR },
          askedId: testUuid(`asked-${i}`),
        })),
      );
    expect(issuesOf(many(30))).toEqual([]);
    expect(issuesOf(many(31))).toEqual(['Спрошенных — до 30']);
  });

  it('вопрос — до 4000 знаков, остальные подписи — до 500', () => {
    const asks = (length: number) =>
      withQuestions({ ...words, text: 'я'.repeat(length) });
    expect(issuesOf(asks(4000))).toEqual([]);
    expect(issuesOf(asks(4001))).toHaveLength(1);
    const { occasion } = roundInput;
    const called = (length: number) => ({
      ...roundInput,
      occasion: { ...occasion, label: 'я'.repeat(length) },
    });
    expect(issuesOf(called(500))).toEqual([]);
    expect(issuesOf(called(501))).toHaveLength(1);
    const coded = (length: number) =>
      withQuestions({ ...words, code: 'я'.repeat(length) });
    expect(issuesOf(coded(500))).toEqual([]);
    expect(issuesOf(coded(501))).toHaveLength(1);
  });

  it('листы вместе — до 200 КБ, считая байтами', () => {
    // Знак кириллицы — два байта: 25 вопросов по 4000 — чуть больше 195 КБ.
    const long = (count: number) =>
      withQuestions(
        ...Array.from({ length: count }, (_, i) => ({
          ...{ code: `q${i}`, kind: 'words', text: 'я'.repeat(4000) },
        })),
      );
    expect(issuesOf(long(25))).toEqual([]);
    expect(issuesOf(long(26))).toEqual(['Листы вместе больше 200 КБ']);
  });
});
