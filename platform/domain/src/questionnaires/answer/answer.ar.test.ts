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

/** Выбор открывает обязательный вопрос словами. */
const BRANCHED: Questions = {
  sheet: {
    code: 'mentor',
    parts: [
      {
        ...{ code: 'week', about: 'occasion' },
        questions: [
          {
            ...{ code: 'late', text: 'Опоздания?', kind: 'choice' },
            ...{ required: true, min: 2, max: 2 },
            options: [
              { code: 'yes', label: 'Да', clarify: true },
              { code: 'no', label: 'Нет' },
              { code: 'some', label: 'Бывало' },
            ],
          },
          {
            ...{ code: 'why', text: 'Почему?', kind: 'words' },
            ...{ required: true },
            showIf: [{ question: 'late', options: ['yes'] }],
          },
        ],
      },
    ],
  } as Questions['sheet'],
};
const late: Place = { part: 'week', question: 'late' };
const why: Place = { part: 'week', question: 'why' };

describe('AnswerAr.revise', () => {
  const revise = (answer: AnswerAr, place: Place, said: Said | null, at = T2) =>
    answer.revise(MENTOR_ASKS, { place, said }, at);

  it('черновик — не редакция: до «Готово» прежнего и дня правки нет', () => {
    const answer = blank();
    expectOk(say(answer, inWeek, { words: 'Раз' }));
    expectOk(say(answer, inWeek, { words: 'Два' }));
    expect(answer.said).toEqual([{ ...inWeek, said: { words: 'Два' } }]);
    expect(answer.previous).toEqual([]);
    expect(answer.revisedAt).toBeUndefined();
  });

  it('прежнее — с днём правки, новое — со своим; то же самое — ничего', () => {
    const answer = blank();
    expectOk(say(answer, inWeek, { words: 'Раз' }));
    const first = revise(answer, inWeek, { words: 'Два' });
    expect(expectOk(first)).toEqual({ changed: true });
    const now = [{ ...inWeek, said: { words: 'Два' }, at: T2 }];
    expect(answer.said).toEqual(now);
    expect(answer.lastSavedAt).toBe(T2);
    const { version } = answer;
    const again = revise(answer, inWeek, { words: 'Два' }, T2 + 1);
    expect(expectOk(again)).toEqual({ changed: false });
    expect(answer.version).toBe(version);
    expect(answer.revisedAt).toBe(T2);
    expect(answer.said).toEqual(now);

    expectOk(revise(answer, inWeek, null, T2 + 2));
    expect(answer.said).toEqual([]);
    expect(answer.previous).toEqual([
      { ...inWeek, said: { words: 'Раз' }, until: T2 },
      { ...inWeek, said: { words: 'Два' }, at: T2, until: T2 + 2 },
    ]);
    expect(answer.revisedAt).toBe(T2 + 2);
    // Снял и сказал снова: день начала — новый, а не до снятия.
    expectOk(revise(answer, inWeek, { words: 'Три' }, T2 + 3));
    expect(answer.said).toMatchObject([{ at: T2 + 3 }]);
  });

  it('тот же выбор в другом порядке — не правка', () => {
    const answer = blank();
    const put = (options: string[], clarify = { yes: 'Пробки' }) => {
      const said = { options, clarify };
      const res = answer.revise(BRANCHED, { place: late, said }, T2);
      return expectOk(res).changed;
    };
    const both: Said = { options: ['yes', 'some'], clarify: { yes: 'Пробки' } };
    expectOk(answer.say(BRANCHED, { place: late, said: both }, T1));
    expect(put(['some', 'yes'])).toBe(false);
    expect(answer.previous).toEqual([]);
    expect(answer.revisedAt).toBeUndefined();
    expect(put(['some', 'yes'], { yes: 'Метель' })).toBe(true);
    expect(put(['yes', 'some'], { yes: 'Метель' })).toBe(false);
    expect(put(['yes'], { yes: 'Метель' })).toBe(true);
  });

  it('не сказал или пропустил — прежнего нет, а день правки есть', () => {
    const answer = blank();
    expectOk(say(answer, inWeek, { skipped: true }));
    expectOk(revise(answer, inWeek, { words: 'Раз' }));
    expectOk(revise(answer, about(STUDENT, 'steps'), always));
    expect(answer.previous).toEqual([]);
    expect(answer.revisedAt).toBe(T2);
    // О ком сказано — и нынешним, и прежним.
    expectOk(revise(answer, about(STUDENT, 'steps'), null));
    expect(answer.everTold.said).toEqual([
      { ...inWeek, said: { words: 'Раз' }, at: T2 },
      { ...about(STUDENT, 'steps'), said: always, at: T2, until: T2 },
    ] as never);
  });

  it('ветка погасла — её слова среди прежних; открыла обязательный — не держит', () => {
    const answer = blank();
    const both: Said = { options: ['yes', 'some'] };
    const put = (place: Place, said: Said | null) =>
      answer.revise(BRANCHED, { place, said }, T2);
    expectOk(answer.say(BRANCHED, { place: late, said: both }, T1));
    const because: Said = { words: 'Пробки' };
    expectOk(answer.say(BRANCHED, { place: why, said: because }, T1));
    expectOk(put(late, { options: ['no', 'some'] }));
    expect(answer.said).toHaveLength(1);
    expect(answer.previous).toEqual([
      { ...late, said: both, until: T2 },
      { ...why, said: because, until: T2 },
    ]);
    expectOk(put(late, both));
    expect(answer.said).toEqual([{ ...late, said: both, at: T2 }]);
    expect(expectOk(put(why, null))).toEqual({ changed: false });
  });

  it('обязательный не снимают и не пропускают; недобрать можно', () => {
    const answer = blank();
    const both: Said = { options: ['yes', 'some'] };
    expectOk(answer.say(BRANCHED, { place: late, said: both }, T1));
    const put = (said: Said | null) =>
      answer.revise(BRANCHED, { place: late, said }, T2);
    for (const said of [null, { options: [] }, { skipped: true as const }]) {
      expectErr(put(said), 'ANSWER_REQUIRED');
    }
    expect(answer.said).toEqual([{ ...late, said: both }]);
    expectOk(put({ options: ['yes'] }));
    // Черновик снимают свободно.
    expectOk(answer.say(BRANCHED, { place: late, said: null }, T2));
  });

  it('не к месту — тем же отказом, что у черновика', () => {
    const answer = blank();
    const lost = revise(answer, about(ROUND, 'steps'), always);
    expectErr(lost, 'ANSWER_OFF_PATH');
    expectErr(revise(answer, inWeek, always), 'ANSWER_DOES_NOT_FIT');
  });

  it('предел — на ответ со всеми редакциями', () => {
    const answer = blank();
    const long = (letter: string) => ({ words: letter.repeat(4000) });
    const letters = [...'абвгдежзиклм'];
    expectOk(say(answer, inWeek, long('я')));
    const res = letters.map((letter) => revise(answer, inWeek, long(letter)));
    expect(res.slice(0, 11).every(({ ok }) => ok)).toBe(true);
    const last = res[11];
    if (!last) throw new Error('ответа нет');
    expectErr(last, 'ANSWER_TOO_LONG');
    expect(answer.said).toEqual([{ ...inWeek, said: long('л'), at: T2 }]);
    expect(answer.previous).toHaveLength(11);
  });
});

describe('AnswerAr.erase', () => {
  it('сказанное уходит в прежние; остаются дни стирания и правки', () => {
    const answer = blank();
    expectOk(say(answer, inWeek, { words: 'Раз' }));
    expectOk(say(answer, about(STUDENT, 'steps'), { skipped: true }));
    const next = { place: inWeek, said: { words: 'Два' } };
    expectOk(answer.revise(MENTOR_ASKS, next, T2));
    expectOk(answer.erase(T2 + 1));
    const { version } = answer;
    expectOk(answer.erase(T2 + 2));
    expect(answer.version).toBe(version);
    expect(answer.said).toEqual([]);
    expect(answer.previous).toEqual([
      { ...inWeek, said: { words: 'Раз' }, until: T2 },
      {
        ...inWeek,
        said: { words: 'Два' },
        at: T2,
        until: T2 + 1,
        erased: true,
      },
    ]);
    expect([answer.revisedAt, answer.erasedAt]).toEqual([T2, T2 + 1]);
  });

  it('стёртое не дописывают', () => {
    const answer = blank();
    expectOk(answer.erase(T1));
    const said = { place: inWeek, said: { words: 'Раз' } };
    const res = answer.revise(MENTOR_ASKS, said, T2);
    expect(expectErr(res, 'ANSWER_ERASED').payload).toEqual({ erasedAt: T1 });
  });

  it('стереть предел не мешает', () => {
    const answer = blank();
    const long = (letter: string) => ({ words: letter.repeat(4000) });
    expectOk(say(answer, inWeek, long('я')));
    for (const letter of 'абвгдежзикл') {
      const next = { place: inWeek, said: long(letter) };
      expectOk(answer.revise(MENTOR_ASKS, next, T2));
    }
    expectOk(answer.erase(T2));
    expect(answer.previous).toHaveLength(12);
  });

  it('ход говорит, когда стёр; ничего не осталось сказанным', () => {
    const answer = blank();
    expectOk(say(answer, inWeek, { words: 'Раз' }));
    expectOk(answer.erase(T2));
    const course = courseOf(MENTOR_ASKS, answer);
    expect(course.erasedAt).toBe(T2);
    expect(course.steps.some((step) => step.said)).toBe(false);
  });
});
