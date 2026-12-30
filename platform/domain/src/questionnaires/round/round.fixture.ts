import type { InputOf } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import { type OpenRound, RoundAr } from './round.ar';
import type { OpenRoundUcDef } from './uc/open-round.uc';

export const ROUND = testUuid('round');
export const POLIS = testUuid('polis');
export const SCHOOL = 'open-school';
/** Студент, о котором спрашивают. */
export const STUDENT = testUuid('student');
/** Второй студент: о нём спрашивают только ментора. */
export const SECOND = testUuid('second');
export const MENTOR = testUuid('mentor');
/** Строка ментора. */
export const BY_MENTOR = testUuid('by-mentor');
/** Строка студента. */
export const BY_STUDENT = testUuid('by-student');
export const T0 = Date.UTC(2027, 0, 11, 9);
export const T1 = T0 + 1000;
export const T2 = T1 + 1000;

export type OpenInput = InputOf<typeof OpenRoundUcDef>;
type AskedInput = OpenInput['asked'][number];
type PartInput = OpenInput['sheets'][number]['parts'][number];
type QuestionInput = PartInput['questions'][number];

export const words: QuestionInput = {
  ...{ code: 'case', text: 'Расскажи случай', kind: 'words' },
};
export const choice: QuestionInput = {
  ...{ code: 'steps', text: 'Держит слово?', kind: 'choice' },
  options: [
    { code: 'always', label: 'Всегда', value: 5 },
    { code: 'never', label: 'Никогда', value: 1 },
  ],
};
const aboutPeople: PartInput = {
  ...{ code: 'students', about: 'people', questions: [choice, words] },
};
const aboutWeek: PartInput = {
  ...{ code: 'week', about: 'occasion', questions: [words] },
};
const aboutSelf: PartInput = {
  ...{ code: 'me', about: 'self', questions: [choice] },
};

const askedAs = (kind: string, text: string) => ({
  ...{ kind, text, refs: { screen: 'round' } },
});

export const byMentor: AskedInput = {
  ...{ askedId: BY_MENTOR, personId: MENTOR, sheet: 'mentor' },
  people: {
    students: [
      { personId: STUDENT, as: { code: 'student', label: 'студент' } },
      { personId: SECOND, as: { code: 'student', label: 'студент' } },
    ],
  },
  task: askedAs('round.mentor', 'Расскажи о студентах'),
};
export const byStudent: AskedInput = {
  ...{ askedId: BY_STUDENT, personId: STUDENT, sheet: 'student' },
  task: askedAs('round.student', 'Расскажи о себе'),
};

/** Ментор — о двух студентах и о неделе, студент — о себе. */
export const roundInput: OpenInput = {
  ...{ roundId: ROUND, polisId: POLIS, refs: { group: 'g1' } },
  occasion: { kind: 'week', key: 'w1', label: 'Первая неделя' },
  sheets: [
    { code: 'mentor', parts: [aboutPeople, aboutWeek] },
    { code: 'student', parts: [aboutSelf] },
  ],
  asked: [byMentor, byStudent],
};

/** Круг, открытый школой; `said` — чем он отличается. */
export function openedRound(said: Partial<OpenRound> = {}): RoundAr {
  const { roundId, ...rest } = roundInput;
  const round = { ...rest, app: SCHOOL, uuid: roundId } as OpenRound;
  return expectOk(RoundAr.create({ ...round, ...said }, T0));
}
