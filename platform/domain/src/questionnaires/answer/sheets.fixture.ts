import { testUuid } from 'dmg-core/testing';
import {
  byStudent,
  MENTOR,
  type OpenInput,
  roundInput,
  STUDENT,
} from '../round/round.fixture';

// Анкеты, о которых шла речь: формы о навыках — от Нурболата, прочие — школы.
// Для кода это данные: ни одной из них он не знает.

export type SheetInput = OpenInput['sheets'][number];
type PartInput = SheetInput['parts'][number];
type QuestionInput = PartInput['questions'][number];
type OptionInput = NonNullable<QuestionInput['options']>[number];
type Trait = NonNullable<QuestionInput['trait']>;
type AskedInput = OpenInput['asked'][number];

/** Соученики ушедшего. */
export const [MARAT, GULNARA] = [testUuid('marat'), testUuid('gulnara')];

/** Круг из одного листа: отвечает один. */
export const roundOf = (
  sheet: SheetInput,
  people?: AskedInput['people'],
): OpenInput => ({
  ...roundInput,
  sheets: [sheet],
  asked: [{ ...byStudent, personId: MENTOR, sheet: sheet.code, people }],
});

const skill = (code: string, label: string): Trait => ({
  axis: { code: 'skill', label: 'Навыки' },
  category: { code: 'team_skills', label: 'Работа в команде' },
  subcategory: { code, label },
});

const STEPS: readonly OptionInput[] = [
  { code: 'never', label: 'Почти никогда', value: 1 },
  { code: 'rarely', label: 'Редко', value: 2 },
  { code: 'sometimes', label: 'Иногда', value: 3 },
  { code: 'often', label: 'Часто', value: 4 },
  { code: 'always', label: 'Почти всегда', value: 5 },
];

/** Поступки и признаки, о которых они говорят. */
const ACTS: readonly (readonly [string, string, Trait])[] = [
  ['explains', 'Объясняет решение', skill('work_quality', 'Качество работы')],
  ['tells', 'Говорит, что не вышло', skill('honesty', 'Честность')],
  ['fixes', 'Исправляет замечания', skill('communication', 'Общение')],
  ['warns', 'Предупреждает заранее', skill('responsibility', 'Слово')],
  ['helps', 'Помогает другим', skill('mutual_help', 'Взаимопомощь')],
  ['offers', 'Предлагает своё', skill('initiative', 'Инициатива')],
];
export const ACT_CODES = ACTS.map(([code]) => code);

const acts = (): OptionInput[] =>
  ACTS.map(([code, label, trait]) => ({ code, label, trait }));

const aboutStudent = (questions: QuestionInput[]): PartInput => ({
  ...{ code: 'student', about: 'people', questions },
});
export const ONE_STUDENT = {
  student: [{ personId: STUDENT, as: { code: 'student', label: 'студент' } }],
};

/** Форма 1: случай, пять строк, низкое просят объяснить. */
export const FIVE_LINES: SheetInput = {
  code: 'five-lines',
  parts: [
    aboutStudent([
      { code: 'case', text: 'Вспомни один случай', kind: 'words' },
      ...ACTS.slice(0, 5).flatMap(([code, text, trait]): QuestionInput[] => [
        { ...{ code, text, trait }, kind: 'choice', options: [...STEPS] },
        {
          ...{ code: `${code}-why`, text: 'Расскажи, что было' },
          kind: 'words',
          showIf: [{ question: code, options: ['never', 'rarely'] }],
        },
      ]),
      { code: 'grow', text: 'Над чем поработать?', kind: 'words' },
    ]),
  ],
};

/** Форма 2: отметь не меньше пяти, о каждом — как обычно бывает. */
export const AT_LEAST_FIVE: SheetInput = {
  code: 'at-least-five',
  parts: [
    aboutStudent([
      {
        ...{ code: 'seen', text: 'Что замечал?', kind: 'choice' },
        ...{ required: true, min: 5, max: ACTS.length, options: acts() },
      },
      ...ACTS.map(
        ([code, text, trait]): QuestionInput => ({
          ...{ code: `${code}-usual`, text: `${text}: как обычно?`, trait },
          ...{ kind: 'choice', required: true, options: [...STEPS] },
          showIf: [{ question: 'seen', options: [code] }],
        }),
      ),
    ]),
  ],
};

/** Форма 3: три сильных, от одного до трёх на вырост. */
export const STRONG_AND_GROW: SheetInput = {
  code: 'strong-and-grow',
  parts: [
    aboutStudent([
      {
        ...{ code: 'strong', text: 'Три сильных', kind: 'choice' },
        ...{ required: true, min: 3, max: 3, options: acts() },
      },
      {
        ...{ code: 'grow', text: 'Что на вырост?', kind: 'choice' },
        ...{ required: true, min: 1, max: 3, options: acts() },
      },
      ...ACTS.map(
        ([code, text, trait]): QuestionInput => ({
          ...{ code: `${code}-usual`, text: `${text}: как обычно?`, trait },
          kind: 'choice',
          options: [...STEPS, { code: 'once', label: 'Видел один раз' }],
          showIf: [
            { question: 'strong', options: [code] },
            { question: 'grow', options: [code] },
          ],
        }),
      ),
    ]),
  ],
};

const REASONS: OptionInput[] = [
  { code: 'time', label: 'Не хватило времени' },
  { code: 'hard', label: 'Оказалось слишком трудно' },
  { code: 'no_help', label: 'Не получалось, а помощи не было' },
  { code: 'shy', label: 'Было неловко спросить' },
  { code: 'lonely', label: 'Было одиноко' },
  { code: 'unlike', label: 'Учёба оказалась не такой, как думалось' },
  { code: 'personal', label: 'Личное, рассказывать не хочу' },
  { code: 'other', label: 'Другое', clarify: true },
];

/** Лист ушедшего, `open-school`: questions.md, § 4. */
export const LEFT_EARLY: SheetInput = {
  code: 'left-early',
  parts: [
    {
      ...{ code: 'study', label: 'Об учёбе', about: 'occasion' },
      questions: [
        {
          ...{ code: 'reasons', text: 'Что помешало?', kind: 'choice' },
          ...{ min: 1, max: REASONS.length, options: REASONS },
        },
      ],
    },
    {
      ...{ code: 'mentor', label: 'О менторе', about: 'people' },
      questions: [
        {
          ...{ code: 'notices', text: 'Замечает, когда кто-то пропадает' },
          ...{ kind: 'choice', options: [...STEPS] },
        },
        {
          ...{ code: 'clear', text: 'Объясняет понятно' },
          ...{ kind: 'choice', options: [...STEPS] },
        },
      ],
    },
    {
      ...{ code: 'stay', about: 'occasion' },
      questions: [
        { code: 'help', text: 'Что помогло бы остаться?', kind: 'words' },
      ],
    },
    {
      ...{ code: 'thanks', label: 'Спасибо', about: 'people', pick: true },
      canAdd: { as: { code: 'other', label: 'из школы' } },
      questions: [
        { code: 'for', text: 'За что?', kind: 'words', required: true },
      ],
    },
  ],
};
export const LEFT_EARLY_PEOPLE = {
  mentor: [{ personId: MENTOR, as: { code: 'mentor', label: 'ментор' } }],
  thanks: [MARAT, GULNARA].map((personId) => ({
    ...{ personId, as: { code: 'classmate', label: 'соученик' } },
  })),
};

/** Выбор по кодам; школа зовёт это `multiple`, у нас — от одного до всех. */
const pickOf = (
  code: string,
  text: string,
  codes: readonly string[],
  more: Partial<QuestionInput> = {},
): QuestionInput => ({
  ...{ code, text, kind: 'choice', required: true },
  options: codes.map((each) => ({
    ...{ code: each, label: each },
    ...(each === 'other' && { clarify: true as const }),
  })),
  ...more,
});
const many = (codes: readonly string[]) => ({ min: 1, max: codes.length });
const inPace = (pace: string) => ({
  showIf: [{ question: 'intensity', options: [pace] }],
});
const FOUND = [
  ...['friends', 'instagram', 'telegram', 'banners', 'flyers', 'other'],
];
const INTEREST = [
  ...['free', 'professionals', 'content', 'reviews', 'friend_review', 'other'],
];
const DAYS = ['any', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const HOURS = [
  ...['any', 'before_9', '9_11', '11_13', '14_16', '16_18', '18_20'],
  'after_20',
];

/** Анкета курса, `open-school`: `wish/pools/course.json`, коды — её. */
export const COURSE: SheetInput = {
  code: 'course',
  parts: [
    {
      ...{ code: 'me', about: 'self' },
      questions: [
        pickOf('how_found', 'Как ты нашёл нас?', FOUND, many(FOUND)),
        pickOf(
          'interest_reason',
          'Почему мы заинтересовали тебя?',
          INTEREST,
          many(INTEREST),
        ),
        pickOf('experience', 'Какой у тебя опыт программирования?', [
          ...['beginner', 'tried_alone', 'some_knowledge', 'advanced'],
        ]),
        pickOf('language', 'Какой язык тебе интересен?', [
          ...['js_ts', 'python', 'unsure'],
        ]),
        pickOf('format', 'Какой формат тебя интересует?', [
          ...['offline', 'online_other_city', 'online_uralsk', 'online_solo'],
        ]),
        pickOf('goals', 'Определи свой темп и цели', [
          ...['lowcode', 'fullstack', 'undecided'],
        ]),
        pickOf('intensity', 'Выбери подходящую интенсивность', [
          ...['base', 'intensive'],
        ]),
        pickOf('base_days', 'Какой день недели предпочтителен?', DAYS, {
          ...{ ...many(DAYS), ...inPace('base') },
        }),
        pickOf('base_time', 'Какое время предпочтительно?', HOURS, {
          ...{ ...many(HOURS), ...inPace('base') },
        }),
        pickOf(
          'intensive_time',
          'Какое время предпочтительно?',
          ['any', 'before_noon', 'after_noon', 'in_the_evening'],
          inPace('intensive'),
        ),
        {
          ...{ code: 'goal_text', text: 'Чего ты хочешь достичь?' },
          ...{ kind: 'words', required: true },
        },
      ],
    },
  ],
};
