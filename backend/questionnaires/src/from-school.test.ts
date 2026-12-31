import type { Database } from 'bun:sqlite';
import { beforeEach, describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import { FromSchool } from './from-school';
import {
  ALIEN,
  as,
  GUEST,
  MENTOR,
  openInput,
  POLIS,
  QuestionnairesStand,
  ROUND,
  SCHOOL,
  SECOND,
  STUDENT,
  T0,
} from './questionnaires.fixture';

// Прежние записи школы кругами polis: что видно после переноса, повтор и отмена.
// Слова и люди выдуманы; форма файла — образца школы.

const day = (at: number, hour = 9) => Date.UTC(2026, 9, at, hour);
const id = (name: string) => testUuid(name);
const mark = (code: string, label: string) => ({ code, label });
const text = (code: string, words: string) => ({
  ...{ code, about: 'people' },
  questions: [{ code: 'text', text: words, kind: 'words' }],
});
const person = (personId: string, code: string) => ({
  ...{ personId, as: mark(code, code) },
});
const about = (part: string, personId: string, words: string, at: number) => ({
  ...{ part, personId, question: 'text', said: { words }, at },
});

/** Окно отзывов: ментор — о студенте, студент — о менторе и соученике. */
const window = (key: string, opened: number, rest: object) => ({
  ...{ roundId: id(key), app: SCHOOL, polisId: POLIS, openedAt: day(opened) },
  occasion: { kind: 'study-ended', key, label: `Окончил ${key}` },
  refs: { streamId: 's1', settledAt: '2026-10-09' },
  expiresAt: day(opened + 7),
  sheets: [
    { code: 'mentor', parts: [text('student', 'Отзыв о студенте')] },
    {
      code: 'student',
      parts: [text('mentor', 'О менторе'), text('classmates', 'О соученике')],
    },
  ],
  asked: [
    {
      ...{ askedId: id(`${key}-m`), personId: MENTOR, sheet: 'mentor' },
      people: { student: [person(STUDENT, 'student')] },
    },
    {
      ...{ askedId: id(`${key}-s`), personId: STUDENT, sheet: 'student' },
      people: {
        mentor: [person(MENTOR, 'mentor')],
        classmates: [person(SECOND, 'classmate'), person(ALIEN, 'classmate')],
      },
    },
  ],
  ...rest,
});

const course = [
  {
    ...{ code: 'why', text: 'Зачем тебе курс?', kind: 'choice' },
    required: true,
    options: [
      { ...mark('job', 'Работа'), clarify: true },
      { ...mark('fun', 'Интерес'), value: 2 },
    ],
  },
  {
    ...{ code: 'where', text: 'Кем?', kind: 'words' },
    showIf: [{ question: 'why', options: ['job'] }],
  },
  { code: 'time', text: 'Сколько времени есть?', kind: 'words' },
];
/** Анкета желающего: один спрошенный говорит о себе. */
const wish = (key: string, opened: number, rest: object) => ({
  ...{ roundId: id(key), app: SCHOOL, polisId: POLIS, openedAt: day(opened) },
  occasion: { kind: 'course-wish', key, label: 'Анкета курса' },
  ...{ refs: { courseId: 'c1' }, personal: true },
  sheets: [
    {
      code: 'course',
      parts: [{ code: 'wish', about: 'self', questions: course }],
    },
  ],
  asked: [{ askedId: id(`${key}-w`), personId: STUDENT, sheet: 'course' }],
  answers: [],
  ...rest,
});
const told = (question: string, said: object, at: number) => ({
  ...{ part: 'wish', question, said, at },
});
const JOB = { options: ['job'], clarify: { job: 'Хочу\r\nв команду ' } };

const [ALL, LATE, EMPTY] = ['all', 'late', 'empty'];
const [DONE, LEFT, IDLE, GOING] = ['done', 'left', 'idle', 'going'];

const rounds = {
  [ALL]: window(ALL, 1, {
    closed: { by: 'all', at: day(3) },
    answers: [
      {
        askedId: id('all-m'),
        said: [about('student', STUDENT, 'Дошёл до конца', day(2))],
        finishedAt: day(2),
      },
      {
        askedId: id('all-s'),
        said: [
          about('mentor', MENTOR, 'Отвечал быстро', day(3)),
          about('classmates', SECOND, ' Помогал \r\n с тестами ', day(2)),
        ],
        finishedAt: day(3),
      },
    ],
  }),
  [LATE]: window(LATE, 4, {
    closed: { by: 'expired', at: day(11) },
    answers: [
      {
        askedId: id('late-s'),
        said: [about('classmates', SECOND, 'Держит слово', day(5))],
        finishedAt: day(5),
      },
    ],
  }),
  [EMPTY]: window(EMPTY, 5, {
    ...{ closed: { by: 'expired', at: day(12) }, answers: [] },
  }),
  [DONE]: wish(DONE, 6, {
    closed: { by: 'all', at: day(7) },
    answers: [
      {
        askedId: id('done-w'),
        said: [
          told('why', JOB, day(6)),
          told('where', { words: 'Тестировщиком' }, day(7)),
          told('time', { skipped: true }, day(6)),
        ],
        finishedAt: day(7),
      },
    ],
  }),
  [LEFT]: wish(LEFT, 7, {
    closed: { by: 'app', at: day(9), reason: ' Прервал анкету ' },
    answers: [
      {
        askedId: id('left-w'),
        said: [told('why', { options: ['fun'] }, day(8))],
      },
    ],
  }),
  [IDLE]: wish(IDLE, 8, {
    closed: { by: 'app', at: day(20), reason: 'Долго не продолжал' },
  }),
  [GOING]: wish(GOING, 9, {
    asked: [
      {
        ...{ askedId: id('going-w'), personId: STUDENT, sheet: 'course' },
        task: { kind: 'questionnaire.complete', key: id('going-w') },
      },
    ],
    answers: [
      {
        askedId: id('going-w'),
        said: [told('why', { options: ['fun'] }, day(10))],
      },
    ],
  }),
};
type Rounds = typeof rounds;
type Round = Rounds[string];
type Labeled = { readonly personal?: boolean };
const SIZE = Object.keys(rounds).length;

const fileOf = (all: Record<string, object>) => ({
  rounds: Object.values(all),
});
const file = fileOf(rounds);
/** Тот же файл, где у этого круга иначе. */
const fileWith = (key: string, more: object) =>
  fileOf({ ...rounds, [key]: { ...(rounds[key] as Round), ...more } });

let stand: QuestionnairesStand;
let school: FromSchool;
beforeEach(() => {
  stand = new QuestionnairesStand();
  school = new FromSchool(stand.store, T0);
});
const move = (what: unknown = file) => school.move(what, [POLIS]);

/** Всё, что лежит в базе, по таблицам. */
const dump = async () => {
  let found: [string, unknown[]][] = [];
  const read = (db: Database) => {
    const rows = ['round', 'answer', 'asked', 'about', 'dmg_event'].map(
      (table): [string, unknown[]] => [
        table,
        db.query(`SELECT * FROM "${table}"`).all(),
      ],
    );
    found = structuredClone(rows);
  };
  await stand.store.commit([read], []);
  return found;
};
const roundOf = async (key: string) =>
  expectOk(await stand.round(GUEST, id(key)));

describe('Перенос: что видно после', () => {
  beforeEach(async () => {
    expect(await move()).toMatchObject({ moved: SIZE, skipped: 0 });
  });

  it('отзывы — с прежними днями, авторами и словами', async () => {
    expect(await roundOf(ALL)).toMatchObject({
      ...{ app: SCHOOL, polisId: POLIS, imported: true },
      refs: { streamId: 's1', settledAt: '2026-10-09' },
      ...{ openedAt: day(1), expiresAt: day(8) },
      closed: { by: 'all', at: day(3) },
      ...{ asked: 2, answered: 2 },
      answers: [
        { personId: MENTOR, finishedAt: day(2), answered: true },
        {
          ...{ personId: STUDENT, finishedAt: day(3) },
          said: [
            { part: 'mentor', said: { words: 'Отвечал быстро' } },
            { part: 'classmates', said: { words: 'Помогал \n с тестами' } },
          ],
        },
      ],
    });
    // Двоим — в разные дни: свой день у того, чей не «Готово».
    const said = (await roundOf(ALL)).answers?.[1]?.said;
    expect(said?.[0]).not.toHaveProperty('at');
    expect(said?.[1]).toHaveProperty('at', day(2));
    const { items } = expectOk(await stand.about({ personIds: [SECOND] }));
    expect(items[0]?.said[0]).not.toHaveProperty('at');
    expect(items[1]?.said).toMatchObject([{ at: day(2) }]);
    expect(items).toMatchObject([
      {
        ...{ roundId: id(LATE), author: { personId: STUDENT }, asked: 1 },
        ...{ finishedAt: day(5), closedAt: day(11), imported: true },
        said: [{ words: 'Держит слово' }],
      },
      { roundId: id(ALL), finishedAt: day(3), answered: 1, imported: true },
    ]);
  });

  it('анкеты персональные, отзывы — нет', async () => {
    expect(await roundOf(DONE)).toMatchObject({ personal: true });
    expect(await roundOf(ALL)).not.toHaveProperty('personal');
  });

  it('пустое окно — спросили двоих, не сказал никто', async () => {
    expect(await roundOf(EMPTY)).toMatchObject({
      ...{ closed: { by: 'expired', at: day(12) }, asked: 2, answered: 0 },
    });
  });

  it('законченная анкета: уточнение, ветка, пропуск не виден', async () => {
    const round = await roundOf(DONE);
    expect(round.answers?.[0]?.said).toEqual([
      {
        ...{ part: 'wish', question: 'why' },
        said: { options: ['job'], clarify: { job: 'Хочу\nв команду' } },
        at: day(6),
      },
      { part: 'wish', question: 'where', said: { words: 'Тестировщиком' } },
    ]);
  });

  it('прерванная — с причиной, а черновик не открылся', async () => {
    const round = await roundOf(LEFT);
    expect(round.closed).toEqual({
      ...{ by: 'app', at: day(9), reason: 'Прервал анкету' },
    });
    expect(round.answers).toMatchObject([{ answered: false, said: [] }]);
    const own = expectOk(await stand.mine(id('left-w'), as(STUDENT)));
    expect(own.answer).toMatchObject({ state: 'started', left: 1 });
  });

  it('идущая: ход прежний, день — последнего слова, отметка есть', async () => {
    const { items } = expectOk(await stand.progress());
    expect(items).toMatchObject([
      {
        ...{ roundId: id(GOING), openedAt: day(9), imported: true },
        asked: [{ state: 'started', lastSavedAt: day(10), left: 1 }],
      },
    ]);
  });

  it('идущая: перенесённое после «Готово» — своим днём, дописанное — днём «Готово»', async () => {
    const askedId = id('going-w');
    const time = { ...{ askedId, part: 'wish', question: 'time' } };
    const save = { ...time, said: { words: 'Вечера' } };
    expectOk(await stand.save(save, as(STUDENT)));
    expectOk(await stand.finish(askedId, as(STUDENT)));
    const [answer] = (await roundOf(GOING)).answers ?? [];
    expect(answer?.finishedAt).toBe(T0);
    expect(answer?.said).toEqual([
      {
        ...{ part: 'wish', question: 'why', at: day(10) },
        said: { options: ['fun'] },
      },
      { part: 'wish', question: 'time', said: { words: 'Вечера' } },
    ]);
  });

  it('у обычного круга отметки нет ни в одном чтении', async () => {
    expectOk(await stand.open());
    const { items } = expectOk(await stand.progress());
    const usual = items.find(({ roundId }) => roundId === ROUND);
    expect(usual).toBeDefined();
    expect(usual).not.toHaveProperty('imported');
    expectOk(await stand.close());
    const round = expectOk(await stand.round(GUEST));
    expect(round).not.toHaveProperty('imported');
  });

  it('ни вестей, ни задач; задание перенесённого не берёт', async () => {
    expect(await stand.notices()).toEqual([]);
    const before = await dump();
    expect(await stand.settle()).toEqual({ processed: 0, failed: 0 });
    expect(await dump()).toEqual(before);
    expect(stand.projects.received).toEqual([]);
    expect(stand.tasks.size).toBe(0);
  });
});

/** Идущий круг на двоих: первый закончил, второй только отметил, о ком скажет. */
const DUO = 'duo';
const line = (askedId: string, personId: string, other: string) => ({
  ...{ askedId, personId, sheet: 'team' },
  people: { team: [person(other, 'mate')] },
  task: { kind: 'team.tell', key: askedId },
});
const duo = (picked: string[] = [MENTOR]) =>
  wish(DUO, 9, {
    sheets: [
      { code: 'team', parts: [{ ...text('team', 'О соседе'), pick: true }] },
    ],
    asked: [
      line(id('duo-m'), MENTOR, STUDENT),
      line(id('duo-s'), STUDENT, MENTOR),
    ],
    answers: [
      {
        ...{ askedId: id('duo-m'), picked: { team: [STUDENT] } },
        said: [about('team', STUDENT, 'Помог', day(10))],
        finishedAt: day(11),
      },
      { askedId: id('duo-s'), picked: { team: picked }, said: [] },
    ],
  });

describe('Перенос: отмеченные и пустое', () => {
  it('идущий на двоих: отметка цела, а задача закончившего закрыта', async () => {
    await move(fileOf({ duo: duo() }));
    const { items } = expectOk(await stand.progress());
    expect(items[0]?.asked).toMatchObject([
      { state: 'finished', lastSavedAt: day(11), left: 0 },
      { state: 'started', lastSavedAt: day(9), left: 1 },
    ]);
    const own = expectOk(await stand.mine(id('duo-s'), as(STUDENT)));
    expect(own.answer.picked).toEqual({ team: [MENTOR] });
    const round = await stand.roundRepo.findById(id(DUO));
    const states = round?.asked.map(({ taskState }) => taskState);
    expect(states).toEqual(['closed', 'open']);
  });

  it('отмечен тот, кого в списке нет, — отказ со строкой спрошенного', async () => {
    const wrong = move(fileOf({ duo: duo([ALIEN]) }));
    await expect(wrong).rejects.toThrow(`${id(DUO)}: ${id('duo-s')}`);
  });

  it('ничего не сказано — записи ответа нет, даже если назван', async () => {
    const answers = [{ askedId: id('idle-w'), said: [] }];
    const idle = { ...(rounds[IDLE] as Round), answers };
    expect(await move(fileOf({ idle }))).toMatchObject({ moved: 1 });
    expect(await stand.answerRepo.findByRound(id(IDLE))).toEqual([]);
  });

  it('открыт и кончился в один миг — годится', async () => {
    const closed = { by: 'expired', at: day(5) };
    const flash = { ...(rounds[EMPTY] as Round), closed };
    expect(await move(fileOf({ flash }))).toMatchObject({ moved: 1 });
  });

  it('кругов в файле нет — нули, без дней', async () => {
    const { moved, numbers } = await move({ rounds: [] });
    expect(moved).toBe(0);
    expect(numbers[0]).toBe('Кругов: 0');
    expect(numbers.join()).not.toContain('Дни');
  });
});

describe('Перенос: повтор и числа', () => {
  it('числа — как в отчёте школы', async () => {
    const { numbers } = await move();
    expect(numbers).toEqual([
      'Кругов: 7',
      'Окон: 3 — написали все: 1, вышел срок: 2; пустых: 1',
      'Отзывов: 4',
      'Анкет: 4 — законченных: 1, прерванных: 2, идущих: 1',
      'Ответов в анкетах: 5',
      'Спрошенных: 10 — закончили: 4, черновиков: 2; авторов: 2',
      'Персональных: 4',
      'Дни: с 2026-10-01 по 2026-10-20',
    ]);
  });

  it('второй раз не пишет ничего и отвечает теми же числами', async () => {
    const first = await move();
    const before = await dump();
    expect(await move()).toEqual({ ...first, moved: 0, skipped: SIZE });
    expect(first.differs).toEqual([]);
    expect(await dump()).toEqual(before);
  });

  it('записано без метки «персональное», а в файле она есть — differs', async () => {
    const { personal: _, ...open } = rounds[DONE] as Round & Labeled;
    await move(fileOf({ ...rounds, [DONE]: open }));
    expect(await move()).toMatchObject({ moved: 0, differs: [id(DONE)] });
  });

  it('новый круг во втором файле добавлен, прежние — нет', async () => {
    const { [LATE]: late, ...rest } = rounds;
    await move(fileOf(rest));
    const all = { ...rest, late: late as Round };
    expect(await move(fileOf(all))).toMatchObject({
      ...{ moved: 1, skipped: SIZE - 1, differs: [] },
    });
  });

  const { answers } = rounds[DONE] as { answers: { said: object[] }[] };
  const [{ said, ...answer }] = answers as [{ said: object[] }];
  const [why, ...rest] = said;
  const later = [{ ...why, at: day(6, 10) }, ...rest];
  it.each([
    ['слово', { answers: [{ ...answer, said: said.slice(0, 2) }] }],
    ['день слова', { answers: [{ ...answer, said: later }] }],
    ['день конца', { closed: { by: 'all', at: day(8) } }],
    ['refs', { refs: { courseId: 'c2' } }],
    ['ответа нет', { answers: [] }],
    ['подпись', { occasion: { kind: 'course-wish', key: DONE, label: 'Нет' } }],
  ])('разошлось: %s — круг назван и не переписан', async (_what, more) => {
    await move();
    const before = await dump();
    expect(await move(fileWith(DONE, more))).toMatchObject({
      ...{ moved: 0, differs: [id(DONE)] },
    });
    expect(await dump()).toEqual(before);
  });

  it('id занят обычным кругом — расхождение, и он цел', async () => {
    const usual = { ...openInput, roundId: id(DONE) };
    expectOk(await stand.open(usual));
    expect(await move()).toMatchObject({
      ...{ moved: SIZE - 1, skipped: 1, differs: [id(DONE)] },
    });
  });
});

describe('Перенос: отказ до записи', () => {
  const [ask] = (rounds[GOING] as unknown as { asked: [object] }).asked;
  const draft = (...said: object[]) => ({
    answers: [{ askedId: id('going-w'), said }],
  });
  const fun = told('why', { options: ['fun'] }, day(10));
  it.each([
    ['открытый круг со сроком', GOING, { expiresAt: day(30) }],
    ['полиса нет', GOING, { polisId: id('nowhere') }],
    ['слово раньше открытия', GOING, draft({ ...fun, at: day(8) })],
    ['слово из будущего', GOING, draft({ ...fun, at: T0 + 1 })],
    ['конец раньше «Готово»', DONE, { closed: { by: 'all', at: day(6, 10) } }],
    ['конец раньше открытия', EMPTY, { closed: { by: 'app', at: day(4) } }],
    [
      'слово позже «Готово»',
      DONE,
      {
        answers: [
          {
            ...{ askedId: id('done-w'), finishedAt: day(7) },
            said: [{ ...fun, at: day(7, 10) }],
          },
        ],
        closed: { by: 'all', at: day(8) },
      },
    ],
    [
      'нет такого варианта',
      GOING,
      draft(told('why', { options: ['x'] }, day(10))),
    ],
    [
      'ветка выключена',
      GOING,
      draft(fun, told('where', { words: 'Кем-то' }, day(10))),
    ],
    ['два ответа на вопрос', GOING, draft(fun, fun)],
    ['пустой ответ', GOING, draft({ ...fun, said: null })],
    [
      'слово длиннее 4000',
      GOING,
      draft(told('time', { words: 'я'.repeat(4001) }, day(10))),
    ],
    [
      'ответ не спрошенного',
      GOING,
      { answers: [{ askedId: id('nobody'), said: [fun] }] },
    ],
    [
      'ключ задачи чужой',
      GOING,
      { asked: [{ ...ask, task: { kind: 'k', key: 'x' } }] },
    ],
    [
      'задачи нет, а круг идёт',
      GOING,
      { asked: [{ ...ask, task: undefined }] },
    ],
    [
      'задача у закрытого',
      IDLE,
      {
        asked: [
          {
            ...{ askedId: id('idle-w'), personId: STUDENT, sheet: 'course' },
            task: { kind: 'k', key: id('idle-w') },
          },
        ],
      },
    ],
    ['незнакомое поле', GOING, { extra: 'Тайна' }],
  ])('%s', async (_why, key, more) => {
    const refusal = move(fileWith(key, more));
    await expect(refusal).rejects.toThrow(id(key));
    // Круг назван, а что в нём сказано — нет.
    await expect(refusal).rejects.not.toThrow(/Кем-то|Тайна|яяя/);
    expect((await dump()).flatMap(([, rows]) => rows)).toEqual([]);
  });

  it('называет все негодные круги сразу', async () => {
    const wrong = { polisId: id('nowhere') };
    const both = {
      ...rounds,
      [DONE]: { ...(rounds[DONE] as Round), ...wrong },
      [LATE]: { ...(rounds[LATE] as Round), ...wrong },
    };
    const refusal = move(fileOf(both));
    await expect(refusal).rejects.toThrow(id(DONE));
    await expect(refusal).rejects.toThrow(id(LATE));
  });

  it('один круг в файле дважды — не записано ничего', async () => {
    const twice = { rounds: [...file.rounds, rounds[DONE]] };
    await expect(move(twice)).rejects.toThrow();
    expect(await stand.roundRepo.findById(id(ALL))).toBeUndefined();
  });
});

describe('Отмена', () => {
  it('база — как до переноса, новые круги целы', async () => {
    expectOk(await stand.open());
    const before = await dump();
    await move();
    expect(await school.undo()).toEqual({ removed: SIZE, touched: [] });
    expect(await dump()).toEqual(before);
    expect(await school.undo()).toEqual({ removed: 0, touched: [] });
  });

  it('новый круг со словами отмене не мешает', async () => {
    expectOk(await stand.open());
    await move();
    const mine = { askedId: openInput.asked[1]?.askedId ?? '' };
    const said = { part: 'me', question: 'case', said: { words: 'Ровно' } };
    expectOk(await stand.save({ ...mine, ...said }, as(STUDENT)));
    expect(await school.undo()).toEqual({ removed: SIZE, touched: [] });
  });

  const about = { part: 'classmates', personId: SECOND, question: 'text' };
  const [late, going] = [id('late-s'), id('going-w')];
  const time = { askedId: going, part: 'wish', question: 'time' };
  type Touch = [string, string, (at: QuestionnairesStand) => Promise<unknown>];
  it.each<Touch>([
    [
      'правка, от которой круг не меняется',
      LATE,
      (at) =>
        at.revise(
          { askedId: late, ...about, said: { words: 'Не держит' } },
          as(STUDENT),
        ),
    ],
    ['стирание', LATE, (at) => at.erase(late, as(STUDENT))],
    ['стёртый черновик', LEFT, (at) => at.erase(id('left-w'), as(STUDENT))],
    [
      'своё слово',
      LATE,
      (at) => at.sayOwn('Спасибо', as(SECOND), SCHOOL, id(LATE)),
    ],
    [
      'продолжение',
      GOING,
      (at) => at.save({ ...time, said: { words: 'Час' } }, as(STUDENT)),
    ],
    ['«Готово»', GOING, (at) => at.finish(going, as(STUDENT))],
  ])('%s — отказ целиком, круг назван', async (_what, key, touch) => {
    await move();
    expectOk((await touch(stand)) as never);
    const before = await dump();
    expect(await school.undo()).toEqual({ removed: 0, touched: [id(key)] });
    expect(await dump()).toEqual(before);
  });

  it('первое слово там, где записи ответа не было, — тоже', async () => {
    await move(fileWith(GOING, { answers: [] }));
    expectOk(
      await stand.save({ ...time, said: { words: 'Час' } }, as(STUDENT)),
    );
    expect(await school.undo()).toEqual({ removed: 0, touched: [id(GOING)] });
  });
});

describe('Перенесённое живёт дальше', () => {
  beforeEach(async () => {
    await move();
  });

  it('законченное правят и стирают, прежние слова остаются', async () => {
    const place = { part: 'classmates', personId: SECOND, question: 'text' };
    const next = { askedId: id('late-s'), ...place, said: { words: 'Иначе' } };
    expectOk(await stand.revise(next, as(STUDENT)));
    expectOk(await stand.erase(id('late-s'), as(STUDENT)));
    expect((await roundOf(LATE)).answers?.[1]).toMatchObject({
      ...{ said: [], revisedAt: T0, erasedAt: T0, finishedAt: day(5) },
      previous: [
        { said: { words: 'Держит слово' }, until: T0 },
        { said: { words: 'Иначе' }, until: T0, erased: true },
      ],
    });
  });

  it('идущую заканчивают: прежняя задача закрыта, круг кончился', async () => {
    const going = id('going-w');
    const old = { kind: 'questionnaire.complete', key: going };
    stand.tasks.set(going, { ...old } as never);
    const time = { askedId: going, part: 'wish', question: 'time' };
    const said = { words: 'Час в день' };
    expectOk(await stand.save({ ...time, said }, as(STUDENT)));
    expect(expectOk(await stand.finish(going, as(STUDENT)))).toMatchObject({
      ...{ roundClosed: true, answered: true },
    });
    expect(stand.tasks.size).toBe(0);
    expect(await roundOf(GOING)).toMatchObject({
      ...{ closed: { by: 'all', at: T0 }, imported: true },
    });
  });
});
