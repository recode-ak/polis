import { describe, expect, it } from 'bun:test';
import {
  MENTOR,
  type OpenInput,
  SECOND,
  STUDENT,
  words,
} from '../round/round.fixture';
import { NOTHING, type SaidAt } from './answer.state';
import type { Questions } from './answer-course';
import { whomOf } from './answer-people';

type PartInput = OpenInput['sheets'][number]['parts'][number];
const student = { code: 'student', label: 'студент' };
const mentor = { code: 'mentor', label: 'ментор' };
const other = { code: 'other', label: 'из школы' };
const people = (code: string, more: Partial<PartInput> = {}): PartInput => ({
  ...{ code, about: 'people', questions: [words], ...more },
});
const asks = (
  parts: PartInput[],
  listed: Questions['people'] = {},
): Questions => ({
  ...{ sheet: { code: 'any', parts } as Questions['sheet'], people: listed },
});
const about = (part: string, personId?: string): SaidAt => ({
  ...{ part, question: 'case', said: { words: 'Да' } },
  ...(personId !== undefined && { personId }),
});
const skipped = (part: string, personId: string): SaidAt => ({
  ...{ part, personId, question: 'case', said: { skipped: true } },
});
const both = [STUDENT, SECOND].map((personId) => ({ personId, as: student }));

describe('whomOf', () => {
  it('без отметок спросили о каждом в списке; пропуск — не ответ', () => {
    const questions = asks([people('students')], { students: both });
    const said = [about('students', STUDENT), skipped('students', SECOND)];
    expect(whomOf(questions, { said, picked: {} })).toEqual({
      people: [
        { personId: STUDENT, as: student, answered: true },
        { personId: SECOND, as: student, answered: false },
      ],
      self: false,
    });
  });

  it('отмечает сам: не решил — все в списке, решил — только отмеченные', () => {
    const part = people('thanks', { pick: true, canAdd: { as: other } });
    const questions = asks([part], { thanks: both });
    const who = (picked: Record<string, string[]>) =>
      whomOf(questions, { said: [about('thanks', MENTOR)], picked }).people;
    const silent = (personId: string) => ({
      ...{ personId, as: student, answered: false },
    });
    expect(who({})).toEqual([silent(STUDENT), silent(SECOND)]);
    expect(who({ thanks: [] })).toEqual([]);
    // Добавленный — с меткой части, а не списка.
    expect(who({ thanks: [MENTOR, SECOND] })).toEqual([
      { personId: MENTOR, as: other, answered: true },
      silent(SECOND),
    ]);
  });

  it('в двух частях — один раз, с меткой той, где о нём сказали', () => {
    const questions = asks([people('students'), people('thanks')], {
      students: [{ personId: STUDENT, as: student }],
      thanks: [{ personId: STUDENT, as: mentor }],
    });
    const as = (said: SaidAt[]) => whomOf(questions, { said, picked: {} });
    const [first, second] = [
      about('students', STUDENT),
      about('thanks', STUDENT),
    ];
    const one = (mark: object, answered: boolean) => ({
      people: [{ personId: STUDENT, as: mark, answered }],
      self: false,
    });
    expect(as([second])).toEqual(one(mentor, true) as never);
    expect(as([first, second])).toEqual(one(student, true) as never);
    expect(as([])).toEqual(one(student, false) as never);
  });

  it('о себе — отдельно, о поводе — ни о ком', () => {
    const questions = asks([
      { ...people('me'), about: 'self' },
      { ...people('week'), about: 'occasion' },
    ]);
    const self = (...said: SaidAt[]) => whomOf(questions, { said, picked: {} });
    expect(self(about('me'))).toEqual({ people: [], self: true });
    expect(self(about('week'))).toEqual({ people: [], self: false });
    const silent = { ...about('me'), said: { skipped: true } } as const;
    expect(self(silent)).toEqual({ people: [], self: false });
    expect(whomOf(questions, NOTHING)).toEqual({ people: [], self: false });
  });
});
