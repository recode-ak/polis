import { beforeEach, describe, expect, it } from 'bun:test';
import { ListDoneWorkUcDef } from '@polis/domain/labor/contract';
import { ListPolisesUcDef, PolisErrors } from '@polis/domain/polis/contract';
import {
  ListDealsUcDef,
  ListDoneTasksUcDef,
} from '@polis/domain/projects/contract';
import {
  type Caller,
  CoreErrors,
  GuestCaller,
  type Identified,
} from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { ListPersonReportsUc } from './list-person-reports.uc';
import { ListReportsUc } from './list-reports.uc';
import {
  ALIEN,
  ALONE,
  as,
  GOAL,
  GONE,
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

// Чьи поручения и работа — держат `listDoneTasks` и `listDoneWork`; вид записи
// и границы дня — тест `listReports`. Здесь — что сложено в один список.

let stand: ReportUcStand;
beforeEach(() => {
  stand = new ReportUcStand();
});

const WEEK = { from: '2027-01-08', to: '2027-01-14', timeZone: 'Asia/Oral' };
const ask = (
  input: object = {},
  caller: Caller<Identified> = new GuestCaller(),
) =>
  new ListPersonReportsUc(stand.deps, stand.module).handle(
    { personId: VERA, ...WEEK, ...input } as never,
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
const next = { polisId: NEXT_POLIS, name: 'Другая группа' };
const goal = { projectId: GOAL, name: 'Диплом' };
const site = { projectId: testUuid('site'), name: 'Сайт' };
const vera = { personId: VERA, name: 'Вера' };
const DAY = 86_400_000;
const down = () => CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'сосед' });

/** Дело второго полиса. */
const addSite = () =>
  stand.deals.push({ ...site, polisId: NEXT_POLIS, stages: [] });

describe('ListPersonReportsUc: что входит', () => {
  it('О24: его отчёты, поручения и работа из двух полисов — по дням; чужого нет', async () => {
    addSite();
    const [own, ofApp, there] = [
      testUuid('own'),
      testUuid('of-app'),
      testUuid('there'),
    ];
    const inSite = { projectId: site.projectId };
    // Вперемешку: порядок даёт ответ, а не источник.
    stand.work(T0 + DAY, { workId: there, ...inSite });
    stand.work(T0);
    stand.done(T0 + 1, { polisId: NEXT_POLIS, goal: site });
    const about = { uuid: ofApp, polisId: NEXT_POLIS, personId: VERA };
    stand.seed({ ...about, day: '2027-01-12' });
    stand.seed({ uuid: own, personId: VERA, by: VERA, goalId: GOAL });
    // Те же дни и места, другой человек.
    const hers = { personId: GULNARA };
    stand.work(T0, { workId: testUuid('w2'), ...hers });
    stand.work(T0, { workId: testUuid('w3'), ...inSite, ...hers });
    stand.done(T0, { taskId: testUuid('t2'), assigneeId: GULNARA });
    stand.seed({ uuid: testUuid('r2'), ...hers });

    const entries = await read();
    expect(
      entries.map(({ id, day, polis }) => [id, day.slice(-2), polis]),
    ).toEqual([
      [own, '10', polis],
      [WORK, '11', polis],
      [TASK, '11', next],
      [ofApp, '12', next],
      [there, '12', next],
    ]);
    expect(entries.map(({ goal }) => goal)).toEqual([
      ...[goal, goal, site, undefined, site],
    ]);
    for (const { person } of entries) expect(person).toEqual(vera);
    expect(entries[0]).toMatchObject({ by: vera });
    expect(entries[3]).toMatchObject({ app: SCHOOL });
    expect(await ids({ personId: GULNARA })).toHaveLength(4);
  });

  it('запись — та же, что в listReports: стадия, слова, скрытая и стёртая', async () => {
    stand.stages = [{ stage: 2, name: 'Вёрстка' }];
    const text = { topic: 'Макет', phrase: 'Готов', blocker: 'Нет ключа' };
    stand.work(T0, { stage: 2, text });
    const hidden = { workId: testUuid('hidden'), text: undefined };
    stand.work(T1, { ...hidden, stage: 2, hiddenAt: T1 + 5 });
    stand.done(T1, { goal, closed: { by: LEADER } });
    stand.seed({ personId: VERA }, (report) => report.erase(T1));
    const res = await new ListReportsUc(stand.deps, stand.module).handle(
      { polisId: POLIS, ...WEEK } as never,
      new GuestCaller(),
      TEST_TRACE,
    );
    const { entries } = expectOk(res);
    expect(entries).toHaveLength(4);
    expect(expectOk(await ask()).entries).toEqual(entries);
  });

  it('О111: минуты в отчёте приложения о нём видны, и прежние; общего отчёта с минутами здесь нет', async () => {
    const [text, people] = ['Поток', [{ personId: VERA, text: 'Макет' }]];
    stand.seed({ uuid: testUuid('общий'), text, people, minutes: 90 });
    stand.seed({ personId: VERA, minutes: 45 }, (report) =>
      report.revise({ text: 'Сдала', minutes: 60 }, T1),
    );
    const [entry, ...more] = await read();
    expect(more).toEqual([]);
    expect(entry?.words).toEqual({
      ...{ text: 'Сдала', minutes: 60, at: T1 },
      previous: [{ text: 'Сдала макет', minutes: 45, at: T0 }],
    });
  });

  it('О25: закрыл поручение за другого, назван строкой в общем отчёте — в его срезе нет', async () => {
    stand.done(T0, { assigneeId: GULNARA, closed: { by: VERA } });
    stand.done(T0, { taskId: testUuid('untaken'), assigneeId: undefined });
    stand.seed({ people: [{ personId: VERA, text: 'Макет' }] });
    stand.seed({ uuid: testUuid('about'), personId: GULNARA, by: VERA });
    expect(await read()).toEqual([]);
    expect(await ids({ personId: GULNARA })).toEqual([
      ...[testUuid('about'), TASK],
    ]);
  });

  it('О32: незнакомый человек — пусто без отказа; отчёт приложения о нём — есть, без имени', async () => {
    stand.work(T0);
    expect(expectOk(await ask({ personId: ALIEN }))).toEqual({ entries: [] });
    stand.seed({ personId: ALIEN });
    const [entry] = await read({ personId: ALIEN });
    expect(entry).toMatchObject({ id: REPORT, person: { personId: ALIEN } });
    expect(entry?.person).not.toHaveProperty('name');
  });

  it('О33: цель передали — у работы полис новый, у отчёта и поручения прежний', async () => {
    stand.goal = { polisId: NEXT_POLIS };
    stand.seed({ goalId: GOAL, personId: VERA });
    stand.work(T0);
    stand.done(T1, { goal });
    expect(await read()).toMatchObject([
      { id: REPORT, polis, goal },
      { id: WORK, polis: next, goal },
      { id: TASK, polis, goal },
    ]);
  });

  it('человек из полиса вышел — записи есть', async () => {
    stand.seed({ personId: GONE });
    stand.work(T0, { personId: GONE });
    expect(await ids({ personId: GONE })).toEqual([REPORT, WORK]);
  });

  it('О34: сервис людей молчит — записи есть, person без имени', async () => {
    stand.work(T0);
    stand.done(T1);
    stand.silence();
    const person = { personId: VERA };
    expect(await read()).toEqual([
      expect.objectContaining({ id: WORK, person }),
      expect.objectContaining({ id: TASK, person, by: person }),
    ]);
  });

  it('видят все: гость, другой человек, он сам и приложение без человека', async () => {
    stand.work(T0);
    for (const caller of [new GuestCaller(), as(ALIEN), as(VERA), ALONE]) {
      expect(expectOk(await ask({}, caller)).entries).toHaveLength(1);
    }
  });
});

describe('ListPersonReportsUc: день', () => {
  it('О19: 21:30 UTC 27-го — в Уральске 28-е, по UTC 27-е; ровно в одном дне', async () => {
    const at = Date.UTC(2026, 11, 27, 21, 30);
    stand.work(at);
    stand.done(at);
    const on = async (day: string, timeZone: string) =>
      (await read({ from: day, to: day, timeZone })).map(({ day }) => day);
    const twice = (day: string) => [day, day];
    expect(await on('2026-12-27', 'Asia/Oral')).toEqual([]);
    expect(await on('2026-12-28', 'Asia/Oral')).toEqual(twice('2026-12-28'));
    expect(await on('2026-12-27', 'UTC')).toEqual(twice('2026-12-27'));
    expect(await on('2026-12-28', 'UTC')).toEqual([]);
  });

  it.each([
    ['Pacific/Kiritimati', Date.UTC(2027, 0, 10, 10)],
    ['Pacific/Pago_Pago', Date.UTC(2027, 0, 11, 11)],
  ])('%s: день — от полуночи до полуночи пояса', async (timeZone, start) => {
    const moments = [start - 1, start, start + DAY - 1, start + DAY];
    const works = moments.map((at) => testUuid(`at-${at}`));
    moments.forEach((at, i) => {
      stand.work(at, { workId: works[i] as string });
    });
    const day = { from: '2027-01-11', to: '2027-01-11' };
    expect(await ids({ ...day, timeZone })).toEqual(works.slice(1, 3));
  });

  it('день отчёта от пояса не зависит, оба края входят', async () => {
    for (const day of ['2027-01-10', '2027-01-11', '2027-01-12']) {
      stand.seed({ uuid: testUuid(day), day, personId: VERA });
    }
    const days = { from: '2027-01-11', to: '2027-01-12' };
    expect(await ids({ ...days, timeZone: 'Pacific/Kiritimati' })).toEqual([
      ...[testUuid('2027-01-11'), testUuid('2027-01-12')],
    ]);
  });
});

describe('ListPersonReportsUc: соседи', () => {
  const calls = () => [
    ...stand.projects.received.map(({ def }) => def.name),
    ...stand.labor.received.map(({ def }) => def.name),
    ...stand.polis.received.map(({ def }) => def.name),
    ...stand.users.received.map(({ def }) => def.name),
  ];

  it('записей сколько угодно — вызовов столько же: дела и полисы — одним списком', async () => {
    addSite();
    const seed = (from: number, to: number) => {
      for (let i = from; i < to; i++) {
        const uuid = testUuid(`r-${i}`);
        stand.work(T0 + i, { workId: testUuid(`w-${i}`) });
        stand.done(T0 + i, { taskId: testUuid(`t-${i}`), goal: site });
        stand.seed({ uuid, personId: VERA, goalId: GOAL });
      }
    };
    const expected = [
      ...['listDoneTasks', 'listDeals', 'listDoneWork'],
      ...['listPolises', 'getUsersByIds'],
    ];
    seed(0, 1);
    expect(await read()).toHaveLength(3);
    expect(calls()).toEqual(expected);
    seed(1, 20);
    expect(await read()).toHaveLength(60);
    expect(calls().toSorted()).toEqual([...expected, ...expected].toSorted());
    const { input } = stand.projects.received.at(-1) ?? {};
    const { projectIds } = input as { projectIds: string[] };
    expect(projectIds.toSorted()).toEqual([GOAL, site.projectId].toSorted());
    const asked = stand.users.received.at(-1)?.input as { userIds: string[] };
    expect(asked.userIds).toHaveLength(new Set(asked.userIds).size);
  });

  it('дел у записей нет — о делах не спрашивают', async () => {
    stand.seed({ personId: VERA });
    expect(await read()).toMatchObject([{ id: REPORT, polis }]);
    expect(calls()).not.toContain('listDeals');
  });

  it('дела за краем дней имён не просят', async () => {
    // По UTC это уже 15-е, но миг ещё в запасе.
    stand.work(Date.UTC(2027, 0, 15, 1));
    expect(await read({ timeZone: 'UTC' })).toEqual([]);
    expect(calls()).not.toContain('listDeals');
  });

  it('отказ о месте, которого не называли, — сбой, а не «пусто»', async () => {
    const polisId = POLIS;
    stand.projects.answer(ListDoneTasksUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId }),
    );
    expectErr(await ask(), 'SERVER_INTERNAL');
  });

  it.each([
    ['поручения', () => stand.projects.answer(ListDoneTasksUcDef, down)],
    ['работа', () => stand.labor.answer(ListDoneWorkUcDef, down)],
    ['дела', () => stand.projects.answer(ListDealsUcDef, down)],
    ['полисы', () => stand.polis.answer(ListPolisesUcDef, down)],
  ])('не ответили: %s — отказ, а не часть списка', async (_, silence) => {
    stand.work(T0);
    silence();
    expectErr(await ask(), 'SERVICE_UNAVAILABLE');
  });
});

describe('ListPersonReportsUc: отказы', () => {
  it.each([
    ['человек не назван', { personId: undefined }],
    ['не uuid', { personId: 'vera' }],
    ['конец раньше начала', { to: '2027-01-07' }],
    ['незнакомый пояс', { timeZone: 'Asia/Uralsk' }],
    ['без пояса', { timeZone: undefined }],
    ['дня нет в календаре', { to: '2027-02-30' }],
  ])('%s — вход не годится', async (_, input) => {
    expectErr(await ask(input), 'INPUT_VALIDATION');
  });
});
