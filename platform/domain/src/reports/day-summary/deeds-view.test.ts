import { describe, expect, it } from 'bun:test';
import { SensitiveMask } from 'dmg-core';
import { TEST_NOW, testUuid } from 'dmg-core/testing';
import * as v from 'valibot';
import { WeekStoryVo } from '../week-report/week-view';
import { DaySummaryVo } from './day-summary-view';

// Образцы — по экранам, которые подтвердил Нурболат (307). Чем структуру
// наполняют и где режут, держат тесты сборки.

const polisOf = (name: string) => ({ polisId: testUuid(name), name });
const goalOf = (name: string) => ({ projectId: testUuid(name), name });
const COMPANY = polisOf('gis-expert');
const SCHOOL = polisOf('open-school');
const DMG = polisOf('dmg');
const [REVIEW, FORMS, WEB, MAP] = [
  goalOf('Код-ревью и парное программирование'),
  goalOf('Анкеты и отзывы'),
  goalOf('Школа в браузере'),
  goalOf('Карта приложений'),
];
const danil = { personId: testUuid('Данияр'), name: 'Данияр' };
const [AT, DUE, TODAY] = [TEST_NOW, '2027-01-15', '2026-12-31'];

const day = {
  ...{ id: testUuid('итог'), polis: SCHOOL, day: TODAY },
  ...{ from: AT, to: AT + 1, timeZone: 'Asia/Oral', missed: 0 },
};
const week = {
  ...{ id: testUuid('неделя'), at: AT },
  ...{ from: '2026-12-28', to: '2027-01-03' },
};
const started = { step: 'started', at: AT, people: [danil] };
const submitted = { step: 'submitted', at: AT, people: [danil] };
// Закрыта раньше, а писали в неё сейчас: последней строкой и не в steps.
const earlier = { step: 'accepted', at: AT, people: [danil], earlier: true };
const blocker = (goal: object, text: string) => ({
  ...{ text, topic: 'Макет', polis: SCHOOL, goal, day: TODAY },
});
const task = (text: string, about: object) => ({
  ...{ taskId: testUuid(text), text, ...about },
});

const goalByTasks = {
  ...{ state: started, count: 6 },
  tasks: {
    done: [
      task('Бот читает пул-реквест', { state: 'done', person: danil, at: AT }),
      task('Позвать на код-ревью', {
        ...{ state: 'done', agent: true, person: danil, at: AT },
      }),
    ],
    open: [
      task('Работа в паре', { state: 'waiting', agent: true }),
      task('Короткая оценка', { state: 'active', person: danil }),
      task('Документы', { state: 'waiting' }),
    ],
    ...{ doneTotal: 3, total: 9, moreDone: 1, moreOpen: 4 },
  },
};
const goalByTopics = {
  ...{ state: started, count: 7 },
  topics: [
    {
      ...{ topic: 'Карта приложений', text: 'Ложная стрелка убрана' },
      ...{ at: AT, count: 4, people: [danil] },
    },
    { text: 'Без темы, записало приложение', at: AT, count: 1 },
  ],
  moreTopics: 2,
  blockers: [blocker(MAP, 'Выпускать ли новую версию ядра')],
  moreBlockers: 1,
};
const formsRow = {
  ...{ goal: FORMS, state: submitted, due: DUE },
  ...{ tasks: { doneTotal: 6, total: 7, done: 3 }, count: 5 },
};
// Цель с вложенными: показана как проект, сданы и впереди — её вложенные.
const around = {
  goals: [formsRow, { goal: MAP, state: { step: 'next', at: AT }, count: 0 }],
  steps: { submitted: 1, next: 1 },
  outside: { count: 4 },
};
// Проект со своим полисом: цели прямо в нём — верхние, открытые всегда started.
const topRow = { ...formsRow, state: started };
const project = {
  goals: [
    topRow,
    { goal: WEB, state: started, current: true, count: 0 },
    { goal: MAP, state: started, count: 1, brief: 'Рассказало приложение.' },
    { goal: REVIEW, state: earlier, count: 2 },
  ],
  moreGoals: 1,
  steps: { started: 4 },
  topics: [{ topic: 'Перевод школы', text: 'Перевели', at: AT, count: 9 }],
  outside: { count: 31, tasks: { done: 2, open: 5 } },
  blockers: [blocker(WEB, 'Ждём макет'), blocker(FORMS, 'Удалять ли список')],
};
const schoolRow = {
  ...{ polis: SCHOOL, due: DUE, steps: { started: 3 } },
  ...{ goals: [topRow], moreGoals: 2, goalsTotal: 3 },
  outside: { count: 31, tasks: { done: 2, open: 5 } },
  blockersTotal: 7,
};
const company = {
  projects: [
    schoolRow,
    { polis: DMG, goalsTotal: 0, outside: { count: 2 } },
    {
      ...{ polis: COMPANY, goal: REVIEW, state: started, count: 9 },
      ...{ ...around, goalsTotal: 2, blockersTotal: 1 },
    },
    {
      ...{ polis: COMPANY, goal: MAP, current: true },
      ...{ state: { step: 'started', at: AT }, count: 0 },
      ...{ tasks: { doneTotal: 1, total: 4, done: 0 }, goalsTotal: 0 },
    },
    {
      ...{ polis: COMPANY, goal: WEB, state: started, current: true },
      brief: 'Прислало приложение.',
    },
    {
      ...{ polis: COMPANY, goal: FORMS, count: 1, goalsTotal: 0 },
      state: { step: 'done', at: AT, earlier: true },
    },
    // «Данных нет»: помечен, и не прислали ничего. Бывает только в дне.
    { polis: polisOf('Сервер') },
  ],
  moreProjects: 1,
  steps: {
    ...{ submitted: 7, started: 9, next: 2 },
    ...{ accepted: 4, done: 1, stopped: 5 },
  },
  // Открытые «Текущие» без движения: записей нет, а счёт задач есть.
  outside: { count: 0, tasks: { done: 0, open: 3 } },
};
const STAGES = [
  ['цель с задачами', { goal: REVIEW }, goalByTasks],
  ['цель с темами', { goal: MAP }, goalByTopics],
  [
    'цель с вложенными',
    { goal: REVIEW },
    {
      ...{ ...goalByTasks, ...around, topics: goalByTopics.topics },
      blockers: [
        blocker(FORMS, 'Удалять ли список'),
        blocker(REVIEW, 'Ждём утверждения экрана'),
      ],
    },
  ],
  ['проект', {}, project],
  [
    'закрытая раньше, с записью',
    { goal: REVIEW },
    { state: earlier, count: 5, topics: goalByTopics.topics },
  ],
  // Записи приложения темой не становятся: о них говорит одно число.
  ['цель, куда писало приложение', { goal: WEB }, { state: started, count: 3 }],
  ['цель без записей', { goal: WEB }, { state: started, count: 0 }],
] as const;

describe('итог дня: структура дел', () => {
  it.each([...STAGES, ['компания', { polis: COMPANY }, company]] as const)(
    '%s — ни одно поле не теряется',
    (_name, place, deeds) => {
      const said = { ...day, ...place, made: 'deeds', deeds };
      expect(v.parse(DaySummaryVo, said)).toEqual(said as never);
    },
  );

  it('прежний ответ, со словами, — как был', () => {
    const cleared = { kind: 'task', id: testUuid('задача') };
    const { day: _day, ...left } = blocker(REVIEW, 'Нет цен');
    const words = {
      ...{ text: 'Корзина считает', people: [{ person: danil, text: 'Он' }] },
      ...{ blockers: [{ ...left, maybeCleared: cleared }], moreBlockers: 2 },
    };
    const said = { ...day, made: 'model', words, standing: { total: 5 } };
    expect(v.parse(DaySummaryVo, said)).toEqual(said as never);
  });

  it('ничего не прислали — ни слов, ни дел', () => {
    const said = { ...day, made: 'none' };
    expect(v.parse(DaySummaryVo, said)).toEqual(said);
  });

  it('незнакомые коды состояний проходят', () => {
    const deeds = {
      state: { step: 'paused', at: AT },
      tasks: {
        ...{ open: [task('Новое', { state: 'frozen' })], doneTotal: 0 },
        total: 1,
      },
    };
    const said = { ...day, goal: REVIEW, made: 'deeds', deeds };
    expect(v.parse(DaySummaryVo, said)).toEqual(said as never);
  });

  it('в журнал операций дела не попадают, как и слова', () => {
    const said = { ...day, made: 'deeds', deeds: goalByTopics };
    expect(new SensitiveMask().apply(DaySummaryVo, said)).toEqual({
      ...{ ...said, deeds: '[redacted]' },
    });
  });
});

describe('неделя: структура дел', () => {
  it.each(STAGES)('%s — та же структура, что в дне', (_name, _place, deeds) => {
    const said = { ...week, made: 'deeds', deeds };
    expect(v.parse(WeekStoryVo, said)).toEqual(said as never);
  });

  it('компания: строки проектов, счёт целей', () => {
    const said = {
      ...{ ...week, made: 'rows', steps: company.steps },
      outside: company.outside,
      rows: company.projects
        .slice(0, -1)
        .map((row) => ({ ...row, made: 'deeds' })),
      other: { count: 3 },
    };
    expect(v.parse(WeekStoryVo, said)).toEqual(said as never);
  });

  it('тихая неделя: сообщать не о чем', () => {
    const said = { ...week, made: 'deeds', quiet: true, deeds: project };
    expect(v.parse(WeekStoryVo, said)).toEqual(said as never);
  });

  const before = {
    ...{ polis: SCHOOL, made: 'list', brief: 'Сайт стоит.' },
    ...{ blockers: [blocker(WEB, 'Ждём макет')], moreBlockers: 2 },
    standing: { due: DUE, accepted: 3, total: 5 },
  };

  it('прежний ответ: рассказ и строки с началом и помехами — как были', () => {
    const words = { text: 'Сайт стоит.', at: AT, blockers: before.blockers };
    const told = { ...week, made: 'list', words, missed: 0 };
    expect(v.parse(WeekStoryVo, told)).toEqual(told as never);
    const rows = { ...week, made: 'rows', rows: [before], moreRows: 1 };
    expect(v.parse(WeekStoryVo, rows)).toEqual(rows as never);
  });

  it('в журнал операций дела, начало отчёта и помехи строк не идут', () => {
    const hidden = '[redacted]';
    const told = project.goals.find(({ goal }) => goal === MAP);
    const row = { ...schoolRow, ...before, goals: [told] };
    const said = { ...week, made: 'rows', deeds: project, rows: [row] };
    expect(new SensitiveMask().apply(WeekStoryVo, said)).toEqual({
      ...{ ...said, deeds: hidden },
      rows: [
        {
          ...{ ...row, brief: hidden, blockers: [hidden] },
          goals: [{ ...told, brief: hidden }],
        },
      ],
    });
  });
});
