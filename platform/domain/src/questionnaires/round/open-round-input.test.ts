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

  const part = (more: object) => ({
    ...{ code: 'me', about: 'people', questions: [words], ...more },
  });
  const canAdd = { as: { code: 'a', label: 'а' } };
  const ask = (more: object) => withQuestions({ ...choice, ...more });
  const shown = (showIf: unknown, ...above: unknown[]) =>
    withQuestions(...above, { ...words, code: 'why', showIf });
  const onSteps = [{ question: 'steps', options: ['always', 'never'] }];

  it.each([
    ['отметить самому', withParts(part({ pick: true }))],
    ['и добавить', withParts(part({ pick: true, canAdd }))],
    ['обязательный', ask({ required: true })],
    ['столько же, сколько вариантов', ask({ min: 2, max: 2 })],
    ['от одного', ask({ min: 1 })],
    ['до двух', ask({ max: 2 })],
    ['условие на выбор выше', shown(onSteps, choice)],
    [
      'вариант просит уточнение',
      ask({ options: [{ code: 'a', label: 'А', clarify: true }] }),
    ],
  ])('%s — проходит', (_name, input) => {
    expect(issuesOf(input)).toEqual([]);
  });

  it.each([
    ['pick не у части о людях', withParts(part({ about: 'self', pick: true }))],
    ['canAdd без pick', withParts(part({ canAdd }))],
    ['min у слов', withQuestions({ ...words, min: 1 })],
    ['max у слов', withQuestions({ ...words, max: 1 })],
    ['min меньше одного', ask({ min: 0, max: 2 })],
    ['max меньше одного', ask({ max: 0 })],
    ['min больше max', ask({ min: 2, max: 1 })],
    ['min больше вариантов', ask({ min: 3, max: 3 })],
    ['условий нет', shown([], choice)],
    [
      'условие без вариантов',
      shown([{ question: 'steps', options: [] }], choice),
    ],
    [
      'условие на вопрос ниже',
      withQuestions({ ...words, showIf: onSteps }, choice),
    ],
    ['условие на себя', ask({ showIf: onSteps })],
    [
      'условие на вопрос словами',
      shown([{ question: 'case', options: ['always'] }], words),
    ],
    [
      'условие на незнакомый вариант',
      shown([{ question: 'steps', options: ['always', 'x'] }], choice),
    ],
    [
      'условие на вопрос другой части',
      withParts(
        { code: 'one', about: 'self', questions: [choice] },
        {
          code: 'two',
          about: 'self',
          questions: [{ ...words, showIf: onSteps }],
        },
      ),
    ],
  ])('%s — отказ', (_name, input) => {
    expect(issuesOf(input)).toHaveLength(1);
  });

  it('min без max — подсказка назвать max: без него выбирают один', () => {
    expect(issuesOf(ask({ min: 2 })).join()).toContain('назови max');
  });

  it('срок и чьи слова — проходят; у того, чьи слова, имя обязательно', () => {
    const wordsOf = { name: 'Гульнара' };
    const said = withAsked(byMentor, { ...byStudent, wordsOf });
    expect(issuesOf({ ...said, expiresAt: 1 })).toEqual([]);
    const nameless = { ...byStudent, wordsOf: { personId: STUDENT } };
    expect(issuesOf(withAsked(nameless))).toHaveLength(1);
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
