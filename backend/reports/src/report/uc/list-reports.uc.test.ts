import { beforeEach, describe, expect, it } from 'bun:test';
import { type Caller, GuestCaller, type Identified } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { ListReportsUc } from './list-reports.uc';
import {
  ALIEN,
  as,
  GOAL,
  GULNARA,
  LEADER,
  NEXT_POLIS,
  POLIS,
  REPORT,
  ReportUcStand,
  SCHOOL,
  T0,
  T1,
  TASK,
  VERA,
  WORK,
} from './report-uc.fixture';

// Выборку поручений держит `listDoneTasks`; здесь — день, порядок и что видно.

let stand: ReportUcStand;
beforeEach(() => {
  stand = new ReportUcStand();
});

const WEEK = { from: '2027-01-08', to: '2027-01-14', timeZone: 'Asia/Oral' };
const ask = (
  input: object = { polisId: POLIS },
  caller: Caller<Identified> = new GuestCaller(),
) =>
  new ListReportsUc(stand.deps, stand.module).handle(
    { ...WEEK, ...input } as never,
    caller,
    TEST_TRACE,
  );
/** Записи, как они уходят по сети: пустых полей в них нет. */
const read = async (input?: object) => {
  const { entries } = expectOk(await ask(input));
  return JSON.parse(JSON.stringify(entries)) as typeof entries;
};
const ids = async (input?: object) => (await read(input)).map(({ id }) => id);

const polis = { polisId: POLIS, name: 'Группа' };
const goal = { projectId: GOAL, name: 'Диплом' };
const vera = { personId: VERA, name: 'Вера' };
const leader = { personId: LEADER, name: 'Нурболат' };

describe('ListReportsUc: запись отчёта', () => {
  it('приложение о человеке в цели: чей труд, кто записал и имена — видно и гостю', async () => {
    stand.seed({ goalId: GOAL, personId: VERA });
    const entry = {
      ...{ kind: 'report', id: REPORT, day: '2027-01-10', at: T0 },
      ...{ person: vera, app: SCHOOL, polis, goal },
      words: { text: 'Сдала макет', at: T0 },
    };
    expect(await read()).toEqual([entry]);
    expect(await read({ goalId: GOAL })).toEqual([entry]);
    expect(expectOk(await ask(undefined, as(ALIEN))).entries).toHaveLength(1);
  });

  it('О6: общий — без person, строки в присланном порядке; незнакомый — без имени', async () => {
    const people = [
      { personId: VERA, text: 'Макет' },
      { personId: ALIEN, text: 'Вёрстка' },
      { personId: GULNARA, text: 'Текст' },
    ];
    stand.seed({ people });
    const [entry] = await read();
    expect(entry).not.toHaveProperty('person');
    expect(entry).not.toHaveProperty('goal');
    expect(entry?.words?.people).toEqual([
      { person: vera, text: 'Макет' },
      { person: { personId: ALIEN }, text: 'Вёрстка' },
      { person: { personId: GULNARA, name: 'Гульнара' }, text: 'Текст' },
    ]);
  });

  it('правленый: прежние слова и строки рядом, с именами; записал человек — by', async () => {
    const people = [{ personId: GULNARA, text: 'Макет' }];
    stand.seed({ by: VERA, people }, (report) =>
      report.revise({ text: 'Иначе' }, T1),
    );
    const [entry] = await read();
    expect(entry).toMatchObject({ by: vera, at: T0 });
    expect(entry).not.toHaveProperty('app');
    const person = { personId: GULNARA, name: 'Гульнара' };
    expect(entry?.words).toEqual({
      ...{ text: 'Иначе', at: T1 },
      previous: [
        { text: 'Сдала макет', at: T0, people: [{ person, text: 'Макет' }] },
      ],
    });
  });

  it('О95: минуты — у своей редакции, и у прежней; не назвали — поля нет', async () => {
    stand.seed({ minutes: 90 }, (report) =>
      report.revise({ text: 'Иначе' }, T1),
    );
    const [entry] = await read();
    expect(entry?.words).toEqual({
      ...{ text: 'Иначе', at: T1 },
      previous: [{ text: 'Сдала макет', minutes: 90, at: T0 }],
    });
  });

  it('стёртый остаётся записью: слов нет, есть когда', async () => {
    stand.seed({}, (report) => report.erase(T1));
    const [entry] = await read();
    expect(entry).toMatchObject({ id: REPORT, app: SCHOOL, erasedAt: T1 });
    expect(entry).not.toHaveProperty('words');
  });
});

describe('ListReportsUc: запись задачи', () => {
  it('О11: закрыл организатор — труд исполнителя, by — кто закрыл', async () => {
    const words = {
      ...{ text: 'Собрал', at: T1 },
      previous: [{ text: 'Начал', at: T0 }],
    };
    stand.done(T0, { goal, closed: { by: LEADER, words } });
    expect(await read()).toEqual([
      {
        ...{ kind: 'task', id: TASK, day: '2027-01-11', at: T0 },
        ...{ person: vera, by: leader, polis, goal, words },
        task: { text: 'Собрать макет' },
      },
    ]);
  });

  it('исполнителя не было, закрыли молча — запись есть, полей нет', async () => {
    stand.done(T0, { assigneeId: undefined });
    const [entry] = await read();
    for (const absent of ['person', 'words', 'erasedAt', 'goal', 'app']) {
      expect(entry).not.toHaveProperty(absent);
    }
    expect(entry).toMatchObject({ id: TASK, by: vera });
  });

  it('слова стёрты — erasedAt', async () => {
    stand.done(T0, { closed: { wordsErasedAt: T1 } });
    expect(await read()).toMatchObject([{ id: TASK, erasedAt: T1 }]);
  });
});

describe('ListReportsUc: день', () => {
  const day = { from: '2027-01-11', to: '2027-01-11' };

  it('О12: 23:30 по поясу — этот день, 00:10 — уже следующий', async () => {
    // В Уральске +5: полночь — 19:00 UTC.
    const [late, next] = [testUuid('late'), testUuid('next')];
    stand.done(Date.UTC(2027, 0, 11, 18, 30), { taskId: late });
    stand.done(Date.UTC(2027, 0, 11, 19, 10), { taskId: next });
    const here = { polisId: POLIS, ...day };
    expect(await ids(here)).toEqual([late]);
    const [tomorrow] = await read({ ...here, from: '2027-01-12', to: WEEK.to });
    expect(tomorrow).toMatchObject({ id: next, day: '2027-01-12' });
    // По UTC обе — 11 января.
    expect(await ids({ ...here, timeZone: 'UTC' })).toEqual([late, next]);
  });

  it.each([
    // День начинается на 14 часов раньше, чем по UTC, и кончается на 11 позже.
    ['Pacific/Kiritimati', Date.UTC(2027, 0, 10, 10)],
    ['Pacific/Pago_Pago', Date.UTC(2027, 0, 11, 11)],
    ['Europe/Berlin', Date.UTC(2027, 0, 10, 23)],
  ])('%s: день — от полуночи до полуночи пояса', async (timeZone, start) => {
    const HOURS = 3_600_000;
    const around = [
      start - 1,
      start,
      start + 24 * HOURS - 1,
      start + 24 * HOURS,
    ];
    const taskIds = around.map((at) => testUuid(`at-${at}`));
    around.forEach((at, i) => {
      stand.done(at, { taskId: taskIds[i] as string });
    });
    expect(await ids({ polisId: POLIS, ...day, timeZone })).toEqual(
      taskIds.slice(1, 3),
    );
  });

  it('в день перевода часов: 23 часа, полночь — по новому времени', async () => {
    const [first, last, after] = ['first', 'last', 'after'].map((name) =>
      testUuid(name),
    ) as [string, string, string];
    stand.done(Date.UTC(2027, 2, 27, 23), { taskId: first });
    stand.done(Date.UTC(2027, 2, 28, 22) - 1, { taskId: last });
    stand.done(Date.UTC(2027, 2, 28, 22), { taskId: after });
    const input = { from: '2027-03-28', to: '2027-03-28' };
    const timeZone = 'Europe/Berlin';
    expect(await ids({ polisId: POLIS, ...input, timeZone })).toEqual([
      first,
      last,
    ]);
  });

  it('день отчёта от пояса не зависит; оба края входят', async () => {
    const days = ['2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13'];
    for (const day of days) stand.seed({ uuid: testUuid(day), day });
    for (const timeZone of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      const input = { from: '2027-01-11', to: '2027-01-12', timeZone };
      expect(await ids({ polisId: POLIS, ...input })).toEqual([
        testUuid('2027-01-11'),
        testUuid('2027-01-12'),
      ]);
    }
  });

  it('самые ранние дни — просто пусто', async () => {
    const input = { from: '1970-01-01', to: '1970-01-01' };
    expect(await read({ polisId: POLIS, ...input })).toEqual([]);
  });
});

describe('ListReportsUc: порядок и место', () => {
  it('день, потом миг, потом id — и у отчётов вперемешку с задачами', async () => {
    const [low, high] = [testUuid('a'), testUuid('b')].toSorted() as [
      string,
      string,
    ];
    const [early, last] = [testUuid('early'), testUuid('last')];
    stand.seed({ uuid: last, day: '2027-01-12', at: T0 - 5 });
    stand.seed({ uuid: high, day: '2027-01-11', at: T0 });
    stand.done(T0, { taskId: low });
    stand.seed({ uuid: early, day: '2027-01-11', at: T0 - 1 });
    expect(await ids()).toEqual([early, low, high, last]);
  });

  it('О14: цель передана — в прежнем прежние, в новом новые, по цели все', async () => {
    const [was, now, wasTask] = ['was', 'now', 'was-task'].map((name) =>
      testUuid(name),
    ) as [string, string, string];
    stand.goal = { polisId: NEXT_POLIS };
    stand.seed({ uuid: was, goalId: GOAL });
    stand.seed({ uuid: now, goalId: GOAL, polisId: NEXT_POLIS });
    stand.done(T0, { taskId: wasTask, goal });
    const next = { polisId: NEXT_POLIS, name: 'Другая группа' };

    const before = await read({ polisId: POLIS });
    expect(before.map(({ id }) => id)).toEqual([was, wasTask]);
    // Имя переданной цели всё равно названо.
    expect(before).toMatchObject([
      { goal, polis },
      { goal, polis },
    ]);
    const after = await read({ polisId: NEXT_POLIS });
    expect(after).toMatchObject([{ id: now, goal, polis: next }]);
    const all = await read({ goalId: GOAL });
    expect(new Map(all.map(({ id, polis }) => [id, polis]))).toEqual(
      new Map([
        [was, polis],
        [now, next],
        [wasTask, polis],
      ]),
    );
  });

  it('цели полиса названы одним списком, а не по одной', async () => {
    stand.seed({ goalId: GOAL });
    expect(await read()).toMatchObject([{ goal, polis }]);
    const asked = stand.projects.received.map(({ def }) => def.name);
    expect(asked).toEqual(['listDoneTasks', 'listDeals']);
  });

  it('имя переданной цели есть, и когда задач в ней нет; спрошено одним вопросом', async () => {
    stand.goal = { polisId: NEXT_POLIS };
    const other = { projectId: testUuid('other'), name: 'Сайт' };
    stand.deals.push({ ...other, polisId: NEXT_POLIS, stages: [] });
    stand.seed({ goalId: GOAL });
    stand.seed({ uuid: testUuid('two'), goalId: other.projectId, at: T1 });
    expect(await read()).toMatchObject([
      { goal, polis },
      { goal: other, polis },
    ]);
    const asked = stand.projects.received.map(({ def }) => def.name);
    expect(asked).toEqual(['listDoneTasks', 'listDeals', 'listDeals']);
  });

  it('записей много — полис спрошен один раз, ушедшее дело названо один раз', async () => {
    stand.goal = { polisId: NEXT_POLIS };
    for (const uuid of [REPORT, testUuid('two')]) {
      stand.seed({ uuid, goalId: GOAL });
    }
    expect(await read()).toMatchObject([
      { goal, polis },
      { goal, polis },
    ]);
    expect(stand.polis.received).toHaveLength(1);
    expect(stand.projects.received.at(-1)?.input).toEqual({
      projectIds: [GOAL],
    });
  });

  it('дело со своим полисом прежние записи отдаёт', async () => {
    stand.goal = { ownPolisId: testUuid('own') };
    stand.seed({ goalId: GOAL });
    expect(await ids({ goalId: GOAL })).toEqual([REPORT]);
  });

  it('сервис людей молчит — записи есть, имён нет', async () => {
    stand.seed({ personId: VERA });
    stand.done(T0);
    stand.silence();
    const person = { personId: VERA };
    const [report, task] = await read();
    expect(report?.person).toEqual(person);
    expect([task?.person, task?.by]).toEqual([person, person]);
  });
});

describe('ListReportsUc: запись «Труда»', () => {
  const stage = { stage: 2, name: 'Вёрстка' };

  it('кто работал, дело, стадия, тема, помеха и слова; by, app и task нет', async () => {
    stand.stages = [{ stage: 1, name: 'Замысел' }, stage];
    const text = { topic: 'Макет', phrase: 'Готов', blocker: 'Нет ключа' };
    stand.work(T0, { stage: 2, recordedAt: T1, text });
    const entry = {
      ...{ kind: 'work', id: WORK, day: '2027-01-11', at: T0 },
      ...{ person: vera, polis, goal },
      work: { recordedAt: T1, topic: 'Макет', blocker: 'Нет ключа', stage },
      words: { text: 'Готов', at: T1 },
    };
    expect(await read()).toEqual([entry]);
    expect(await read({ goalId: GOAL })).toEqual([entry]);
  });

  it('помехи и стадии не было — полей нет', async () => {
    stand.work(T0);
    const [entry] = await read();
    const recordedAt = T0 + 60_000;
    expect(entry?.work).toEqual({ recordedAt, topic: 'Макет' });
  });

  it.each([{ goalId: GOAL }, { polisId: POLIS }])(
    'О19: 21:30 UTC 27-го — в Уральске 28-е, по UTC 27-е; ровно в одном дне, %o',
    async (place) => {
      stand.work(Date.UTC(2026, 11, 27, 21, 30));
      const on = async (day: string, timeZone: string) =>
        (await read({ ...place, from: day, to: day, timeZone })).map(
          (entry) => entry.day,
        );
      expect(await on('2026-12-27', 'Asia/Oral')).toEqual([]);
      expect(await on('2026-12-28', 'Asia/Oral')).toEqual(['2026-12-28']);
      expect(await on('2026-12-27', 'UTC')).toEqual(['2026-12-27']);
      expect(await on('2026-12-28', 'UTC')).toEqual([]);
    },
  );

  it('О20: скрытая — без слов, темы и помехи; есть erasedAt, recordedAt и стадия', async () => {
    stand.stages = [stage];
    stand.work(T0, {
      ...{ stage: 2, recordedAt: T1, text: undefined, hiddenAt: T1 + 5 },
    });
    expect(await read()).toEqual([
      {
        ...{ kind: 'work', id: WORK, day: '2027-01-11', at: T0 },
        ...{ person: vera, polis, goal, erasedAt: T1 + 5 },
        work: { recordedAt: T1, stage },
      } as never,
    ]);
  });

  it('О30: кончилась до полуночи, записана после — день конца, recordedAt позже', async () => {
    // Полночь в Уральске — 19:00 UTC.
    const [endedAt, recordedAt] = [18, 20].map((hour) =>
      Date.UTC(2027, 0, 11, hour, 30),
    ) as [number, number];
    stand.work(endedAt, { recordedAt });
    const [entry] = await read();
    expect(entry).toMatchObject({ day: '2027-01-11', at: endedAt });
    expect(entry?.work?.recordedAt).toBe(recordedAt);
    expect(entry?.words?.at).toBe(recordedAt);
  });

  it('О31: отчёт, поручение и работа одного дня — по at', async () => {
    const day = '2027-01-11';
    stand.work(T0 + 2, { workId: testUuid('late') });
    stand.done(T0 + 1);
    stand.work(T0 - 1);
    stand.seed({ day, at: T0 });
    expect(await ids()).toEqual([WORK, REPORT, TASK, testUuid('late')]);
  });

  it('О22, О33: цель передана — работа у нового полиса, отчёт у прежнего; по цели всё', async () => {
    stand.goal = { polisId: NEXT_POLIS };
    stand.seed({ goalId: GOAL });
    stand.work(T0);
    const next = { polisId: NEXT_POLIS, name: 'Другая группа' };
    expect(await ids()).toEqual([REPORT]);
    expect(await read({ polisId: NEXT_POLIS })).toMatchObject([
      { id: WORK, polis: next, goal },
    ]);
    expect(await read({ goalId: GOAL })).toMatchObject([
      { id: REPORT, polis },
      { id: WORK, polis: next },
    ]);
  });

  it('О23, О28: работа всех дел полиса, каждая при своём деле и своей стадии', async () => {
    const past = { projectId: testUuid('past'), name: 'Диплом прежде' };
    const planned = { stage: 2, name: 'Прежняя' };
    stand.stages = [stage];
    stand.deals.push({ ...past, polisId: POLIS, stages: [planned] });
    stand.work(T0, { stage: 2 });
    const { projectId } = past;
    stand.work(T1, { workId: testUuid('old'), projectId, stage: 2 });
    expect(await read()).toMatchObject([
      { id: WORK, goal, work: { stage } },
      { id: testUuid('old'), goal: past, work: { stage: planned } },
    ]);
  });

  it('дел у полиса нет — «Труд» не спрашивают', async () => {
    stand.goal = { polisId: NEXT_POLIS };
    expect(await read()).toEqual([]);
    expect(stand.labor.received).toEqual([]);
  });

  it('О34: сервис людей молчит — запись есть, person без имени', async () => {
    stand.work(T0);
    stand.silence();
    const [entry] = await read();
    expect(entry).toMatchObject({
      id: WORK,
      words: { text: 'Макет открывается' },
    });
    expect(entry?.person).toEqual({ personId: VERA });
  });
});

describe('ListReportsUc: отказы', () => {
  it('за дни ничего нет — пусто; незнакомые цель и полис — отказ', async () => {
    expect(expectOk(await ask())).toEqual({ entries: [] });
    const id = testUuid('nowhere');
    expectErr(await ask({ polisId: id }), 'POLIS_NOT_FOUND');
    expectErr(await ask({ goalId: id }), 'PROJECT_NOT_FOUND');
  });

  it.each([
    ['ни цели, ни полиса', {}],
    ['и цель, и полис', { polisId: POLIS, goalId: GOAL }],
    ['конец раньше начала', { polisId: POLIS, to: '2027-01-07' }],
    ['незнакомый пояс', { polisId: POLIS, timeZone: 'Asia/Uralsk' }],
    ['без пояса', { polisId: POLIS, timeZone: undefined }],
    ['дня нет в календаре', { polisId: POLIS, to: '2027-02-30' }],
  ])('%s — вход не годится', async (_, input) => {
    expectErr(await ask(input), 'INPUT_VALIDATION');
  });
});
