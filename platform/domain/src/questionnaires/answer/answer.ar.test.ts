import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import {
  BY_MENTOR,
  BY_STUDENT,
  openedRound,
  ROUND,
  SECOND,
  STUDENT,
  T0,
  T1,
  T2,
} from '../round/round.fixture';
import { AnswerAr } from './answer.ar';
import type { Place } from './answer.state';
import { courseOf, type Questions } from './answer-course';
import { isAnswered } from './answer-people';
import type { Said } from './said';

function questionsAt(askedId: string): Questions {
  const found = openedRound().askedAt(askedId);
  if (!found) throw new Error('строки нет');
  return { sheet: found.sheet, people: found.asked.people };
}
const MENTOR_ASKS = questionsAt(BY_MENTOR);
const picked = {};
const always: Said = { options: ['always'] };
const inWeek: Place = { part: 'week', question: 'case' };
const about = (personId: string, question: string): Place => ({
  ...{ part: 'students', personId, question },
});

const blank = () =>
  expectOk(AnswerAr.create({ askedId: BY_MENTOR, roundId: ROUND }, T0));
const say = (
  answer: AnswerAr,
  place: Place,
  said: Said | null,
  at: number = T1,
) => answer.say(MENTOR_ASKS, { place, said }, at);

describe('AnswerAr.say', () => {
  it('запоминает по месту и меняет целиком; то же самое записи не просит', () => {
    const answer = blank();
    expect(isAnswered(answer)).toBe(false);
    expect(expectOk(say(answer, inWeek, { words: 'Раз' })).changed).toBe(true);
    expect(expectOk(say(answer, about(STUDENT, 'steps'), always))).toEqual({
      changed: true,
    });
    expectOk(say(answer, inWeek, { words: 'Два' }, T2));
    expect(answer.said).toEqual([
      { ...about(STUDENT, 'steps'), said: always },
      { ...inWeek, said: { words: 'Два' } },
    ]);
    expect(answer.lastSavedAt).toBe(T2);
    expect(isAnswered(answer)).toBe(true);

    const { version } = answer;
    const again = say(answer, inWeek, { words: 'Два' }, T2 + 1);
    expect(expectOk(again).changed).toBe(false);
    expect(answer.version).toBe(version);
    expect(answer.lastSavedAt).toBe(T2);
  });

  it('null и пустой выбор снимают; снять несказанное — не перемена', () => {
    const answer = blank();
    const place = about(STUDENT, 'steps');
    expect(expectOk(say(answer, place, null)).changed).toBe(false);
    expect(expectOk(say(answer, place, { options: [] })).changed).toBe(false);
    for (const nothing of [null, { options: [] }]) {
      expectOk(say(answer, place, always));
      expect(expectOk(say(answer, place, nothing)).changed).toBe(true);
      expect(answer.said).toEqual([]);
    }
    expect(isAnswered(answer)).toBe(false);
  });

  it.each([
    ['части нет', { ...inWeek, part: 'other' }],
    ['вопроса нет', { ...inWeek, question: 'steps' }],
    ['не назван человек', { part: 'students', question: 'steps' }],
    ['человек лишний', { ...inWeek, personId: STUDENT }],
    ['о нём не спрашивают', about(ROUND, 'steps')],
  ])('%s — ANSWER_OFF_PATH, и снять тоже', (_name, place) => {
    const answer = blank();
    expectErr(say(answer, place, { words: 'Раз' }), 'ANSWER_OFF_PATH');
    expectErr(say(answer, place, null), 'ANSWER_OFF_PATH');
    expect(answer.said).toEqual([]);
  });

  it('не тот вид, лишний вариант, чужой вариант', () => {
    const answer = blank();
    const place = about(STUDENT, 'steps');
    const refused = (at: Place, said: Said, code: string) =>
      expectErr(say(answer, at, said), code as 'ANSWER_DOES_NOT_FIT').payload;
    const misfit = 'ANSWER_DOES_NOT_FIT';
    expect(refused(place, { words: 'Да' }, misfit)).toEqual({ kind: 'choice' });
    expect(refused(inWeek, always, misfit)).toEqual({ kind: 'words' });
    const both = { options: ['always', 'never'] };
    expect(refused(place, both, misfit)).toEqual({ kind: 'choice', max: 1 });
    const alien = refused(
      place,
      { options: ['always', 'x'] },
      'ANSWER_NO_SUCH_OPTION',
    );
    expect(alien as unknown).toEqual({ option: 'x' });
  });

  it('ответ целиком — до 100 КБ; лишнее не записано', () => {
    const [part] = MENTOR_ASKS.sheet.parts;
    const [, asks] = part?.questions ?? [];
    if (!part || !asks) throw new Error('части нет');
    const many = Array.from({ length: 13 }, (_, i) => ({
      ...{ ...asks, code: `q${i}` },
    }));
    const long: Questions = {
      sheet: {
        code: 'long',
        parts: [{ ...part, about: 'self', questions: many }],
      },
    };
    const answer = blank();
    // Знак кириллицы — два байта: двенадцать ответов — 96 КБ, тринадцать — 104.
    const res = many.map(({ code: question }) =>
      answer.say(
        long,
        {
          place: { part: part.code, question },
          said: { words: 'я'.repeat(4000) },
        },
        T1,
      ),
    );
    expect(res.slice(0, 12).every(({ ok }) => ok)).toBe(true);
    const [last] = res.slice(12);
    if (!last) throw new Error('ответа нет');
    expectErr(last, 'ANSWER_TOO_LONG');
    expect(answer.said).toHaveLength(12);
  });
});

describe('courseOf', () => {
  it('шаги — по порядку листа, в части о людях — человек за человеком', () => {
    const course = courseOf(MENTOR_ASKS, { said: [], picked });
    expect(course).toEqual({
      ...{ state: 'new', picked: {}, left: 5 },
      steps: [
        { ...about(STUDENT, 'steps'), state: 'empty' },
        { ...about(STUDENT, 'case'), state: 'empty' },
        { ...about(SECOND, 'steps'), state: 'empty' },
        { ...about(SECOND, 'case'), state: 'empty' },
        { ...inWeek, state: 'empty' },
      ],
    });
  });

  it('часть о себе — без человека; людей не назвали — часть о людях пуста', () => {
    expect(
      courseOf(questionsAt(BY_STUDENT), { said: [], picked }).steps,
    ).toEqual([{ part: 'me', question: 'steps', state: 'empty' }]);
    const { sheet } = MENTOR_ASKS;
    expect(courseOf({ sheet }, { said: [], picked }).steps).toEqual([
      { ...inWeek, state: 'empty' },
    ]);
  });

  it('сказанное — на своём шаге, осталось — остальные; закончен — с мигом', () => {
    const said = [
      { ...inWeek, said: { words: 'Раз' } },
      { ...about(SECOND, 'steps'), said: always },
    ];
    const started = courseOf(MENTOR_ASKS, { said, picked, lastSavedAt: T1 });
    expect(started).toMatchObject({ state: 'started', lastSavedAt: T1 });
    expect(started.left).toBe(3);
    expect(started.steps[2]).toEqual({
      ...{ ...about(SECOND, 'steps'), state: 'answered', said: always },
    });
    const finished = { at: T2, answered: true };
    const done = courseOf(MENTOR_ASKS, {
      ...{ said, picked, lastSavedAt: T1, finished },
    });
    expect(done).toMatchObject({ state: 'finished', finishedAt: T2, left: 3 });
  });
});
