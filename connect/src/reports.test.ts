import { afterEach, describe, expect, it } from 'bun:test';
import type { DomainError, OutputOf, Result } from 'dmg-core';
import {
  expectErr,
  expectOk,
  TEST_NOW,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { consumer } from './consumer.fixture';
import { project } from './index';
import { LiveService, TOLD } from './live-service.fixture';
import type {
  GetSummaryTimeUcDef,
  ListDaySummariesUcDef,
  ListReportsUcDef,
} from './reports';

// Отчётность глазами приложений: по сети и в памяти — одно и то же. Правила
// записи, день и порядок держат тесты `backend/reports`.

const [ANNA, VERA, INNA] = [testUuid(1), testUuid(2), testUuid(3)];
const SCHOOL = 'open-school' as const;
const anna = { personId: ANNA, name: 'Анна' };
const vera = { personId: VERA, name: 'Вера' };
const [FLOW, NEXT, GOAL] = [
  testUuid('flow'),
  testUuid('next'),
  testUuid('goal'),
];
const [REPORT, TASK] = [testUuid('report'), testUuid('task')];

const dir = useTempDir('open-polis-reports-');
let service: LiveService | undefined;
afterEach(async () => {
  await service?.down();
  service = undefined;
});

type App = ReturnType<typeof consumer>;
type Entry = OutputOf<typeof ListReportsUcDef>['entries'][number];
/** Два приложения на одном polis: школа ведёт поток, прочее — чужое. */
type Opened = { readonly school: App; readonly alien: App };

const companies = [
  {
    ...{ polisId: testUuid('school'), name: 'Школа' },
    leader: anna,
    members: [{ ...vera, voice: false }],
  },
];

/** Человек не назван — зовёт само приложение. */
const send = async (app: App, path: string, input: object, uuid?: string) => {
  const [module = '', uc = ''] = path.split('.');
  const res = uuid
    ? app.ask(module, uc, input, uuid)
    : app.alone(module, uc, input);
  return (await res) as Result<unknown, DomainError>;
};
const act = async (app: App, path: string, input: object, uuid?: string) =>
  expectOk(await send(app, path, input, uuid));

const found = (app: App, parentId: string, polisId: string, name: string) => {
  const place = { parentId, kind: 'project', leaderId: ANNA, basis: 'Набор' };
  const flow = { ...place, polisId, name, ownerApp: SCHOOL };
  return act(app, 'polis.foundPolis', flow, ANNA);
};
/** Поток Анны, в нём Вера и её цель: одними операциями в обоих источниках. */
const seed = async (school: App, parentId: string) => {
  await found(school, parentId, FLOW, 'Поток');
  await found(school, parentId, NEXT, 'Второй поток');
  const member = { polisId: FLOW, personId: VERA, voice: false };
  await act(school, 'polis.acceptMember', { ...member, basis: 'Набор' }, ANNA);
  const goal = { projectId: GOAL, polisId: FLOW, name: 'Диплом' };
  const plan = { ...goal, result: 'Защищён', managerId: ANNA };
  await act(school, 'projects.createProject', plan, ANNA);
};

const onService = async (): Promise<Opened> => {
  const people = [anna, vera].map(({ personId: uuid, name }, at) =>
    person({ uuid, name, telegramId: 1 + at }),
  );
  service = new LiveService(dir().path, { people });
  const made = await service.act(ANNA, 'registerPolis', {
    ...{ name: 'Школа', leaderId: ANNA, basis: 'Пример' },
  });
  const { url } = service;
  const school = consumer({ url, app: SCHOOL });
  await seed(school, (made as { polisId: string }).polisId);
  return { school, alien: consumer({ url, app: 'shop' }) };
};
const inMemory = async (): Promise<Opened> => {
  const school = consumer({ companies, app: SCHOOL });
  await seed(school, testUuid('school'));
  // Хранилище в памяти у каждого приложения своё: чужому поток заводят заново.
  const alien = consumer({ companies, app: 'shop' });
  await found(alien, testUuid('school'), FLOW, 'Поток');
  return { school, alien };
};

const day = '2025-12-30';
const today = new Date(TEST_NOW).toISOString().slice(0, 10);
const about = {
  ...{ reportId: REPORT, polisId: FLOW, goalId: GOAL, day },
  ...{ personId: VERA, text: 'Сдала макет' },
};
/** Читает гость: день записи и сегодня — внутри. */
const read = async (app: App, place: object): Promise<Entry[]> => {
  const days = { from: '2020-01-01', to: '2099-01-01', timeZone: 'UTC' };
  const res = await app.ask('reports', 'listReports', { ...days, ...place });
  return (expectOk(res) as { entries: Entry[] }).entries;
};
/** Срез человека за те же дни — тоже гостем. */
const readPerson = async (app: App, personId: string): Promise<Entry[]> => {
  const days = { from: '2020-01-01', to: '2099-01-01', timeZone: 'UTC' };
  const input = { ...days, personId };
  const res = await app.ask('reports', 'listPersonReports', input);
  return (expectOk(res) as { entries: Entry[] }).entries;
};
const at = expect.any(Number);
const polis = { polisId: FLOW, name: 'Поток' };
const goal = { projectId: GOAL, name: 'Диплом' };

describe.each([
  ['живой сервис', onService],
  ['в памяти', inMemory],
] as const)('%s: отчётность', (_, open) => {
  it('О1, О2: школа записала и повторила — запись одна, видна в цели и в потоке', async () => {
    const { school } = await open();
    const record = () => act(school, 'reports.recordAppReport', about);
    expect(await record()).toEqual({ recorded: true });
    expect(await record()).toEqual({ recorded: false });
    const entry = {
      ...{ kind: 'report', id: REPORT, day, at, person: vera, app: SCHOOL },
      ...{ polis, goal, words: { text: 'Сдала макет', at } },
    };
    expect(await read(school, { goalId: GOAL })).toEqual([entry]);
    expect(await read(school, { polisId: FLOW })).toEqual([entry]);
    expect(await read(school, { polisId: NEXT })).toEqual([]);
  });

  it('О5: чужому приложению — ACCESS_DENIED, человеку — UNAUTHORIZED', async () => {
    const { school, alien } = await open();
    const { goalId: _, ...input } = about;
    const path = 'reports.recordAppReport';
    expectErr(await send(alien, path, input), 'ACCESS_DENIED');
    expectErr(await send(school, path, input, ANNA), 'UNAUTHORIZED');
    expect(await read(school, { polisId: FLOW })).toEqual([]);
  });

  it('О6: итог потока — без person, строки в присланном порядке', async () => {
    const { school } = await open();
    const { goalId: _, personId: __, ...common } = about;
    const people = [
      { personId: INNA, text: 'Вёрстка' },
      { personId: VERA, text: 'Макет' },
    ];
    await act(school, 'reports.recordAppReport', { ...common, people });
    expect(await read(school, { polisId: FLOW })).toEqual([
      {
        ...{ kind: 'report', id: REPORT, day, at, app: SCHOOL, polis },
        words: {
          ...{ text: 'Сдала макет', at },
          people: [
            { person: { personId: INNA }, text: 'Вёрстка' },
            { person: vera, text: 'Макет' },
          ],
        },
      },
    ]);
  });

  it('О8: исправили — прежнее рядом; стёрли — ни слова', async () => {
    const { school } = await open();
    await act(school, 'reports.recordAppReport', about);
    const text = 'Сдала два макета';
    await act(school, 'reports.reviseReport', { reportId: REPORT, text });
    const [revised] = await read(school, { goalId: GOAL });
    expect(revised?.words).toEqual({
      ...{ text, at },
      previous: [{ text: 'Сдала макет', at }],
    });

    await act(school, 'reports.eraseReport', { reportId: REPORT });
    const [erased] = await read(school, { goalId: GOAL });
    expect(erased).toEqual({
      ...{ kind: 'report', id: REPORT, day, at, person: vera, app: SCHOOL },
      ...{ polis, goal, erasedAt: at },
    });
  });

  it('О95, О111: минуты потока и Веры — у своей редакции; человек о себе минут не пишет', async () => {
    const { school } = await open();
    const { goalId: _, personId: __, ...common } = about;
    const { text } = common;
    await act(school, 'reports.recordAppReport', common);
    const timed = { reportId: REPORT, text, minutes: 90 };
    await act(school, 'reports.reviseReport', timed);
    const [entry] = await read(school, { polisId: FLOW });
    expect(entry?.words).toEqual({
      ...{ text, minutes: 90, at },
      previous: [{ text, at }],
    });

    const reportId = testUuid('о Вере');
    await act(school, 'reports.recordAppReport', { ...about, reportId });
    const revise = 'reports.reviseReport';
    const hers = { ...timed, reportId };
    const over = await send(school, revise, { ...hers, minutes: 1441 });
    expectErr(over, 'REPORT_OVER_DAY');
    await act(school, revise, hers);
    const [seen] = await readPerson(school, VERA);
    expect(seen).toMatchObject({ id: reportId, person: vera });
    expect(seen?.words).toEqual({
      ...{ text, minutes: 90, at },
      previous: [{ text, at }],
    });

    const mine = testUuid('Вера о себе');
    const own = { ...common, reportId: mine };
    await act(school, 'reports.writeReport', own, VERA);
    const told = { ...timed, reportId: mine };
    expectErr(await send(school, revise, told, VERA), 'REPORT_NO_MINUTES');
  });

  it('О11: поручение — рядом с отчётом человека о себе; труд исполнителя', async () => {
    const { school } = await open();
    const task = { taskId: TASK, polisId: FLOW, goalId: GOAL };
    const given = { ...task, text: 'Собрать макет', assigneeId: VERA };
    await act(school, 'projects.createTask', given, ANNA);
    const done = { taskId: TASK, words: 'Собрала' };
    await act(school, 'projects.completeTask', done, ANNA);
    const { personId: _, ...mine } = about;
    await act(school, 'reports.writeReport', mine, VERA);

    const [own, closed] = await read(school, { goalId: GOAL });
    expect(own).toMatchObject({ kind: 'report', person: vera, by: vera });
    expect(closed).toEqual({
      ...{ kind: 'task', id: TASK, day: expect.any(String), at },
      ...{ person: vera, by: anna, polis, goal },
      ...{ task: { text: 'Собрать макет' }, words: { text: 'Собрала', at } },
    });
  });

  it('О24, О25, О32: срез человека — его записи из двух полисов, чужого и общего нет', async () => {
    const { school } = await open();
    await act(school, 'reports.recordAppReport', about);
    const { goalId: _, personId: __, ...common } = about;
    const there = { ...common, polisId: NEXT };
    const more = [
      { ...there, reportId: testUuid('next-vera'), personId: VERA },
      { ...there, reportId: testUuid('next-anna'), personId: ANNA },
      {
        ...{ ...there, reportId: testUuid('summary') },
        people: [{ personId: VERA, text: 'Макет' }],
      },
    ];
    for (const input of more) {
      await act(school, 'reports.recordAppReport', input);
    }
    const task = { taskId: TASK, polisId: FLOW, goalId: GOAL };
    const given = { ...task, text: 'Собрать макет', assigneeId: VERA };
    await act(school, 'projects.createTask', given, ANNA);
    await act(school, 'projects.completeTask', { taskId: TASK }, ANNA);

    const mine = await readPerson(school, VERA);
    const byId = new Map(mine.map((entry) => [entry.id, entry]));
    expect(byId.get(REPORT)).toEqual({
      ...{ kind: 'report', id: REPORT, day, at, person: vera, app: SCHOOL },
      ...{ polis, goal, words: { text: 'Сдала макет', at } },
    });
    expect(byId.get(testUuid('next-vera'))?.polis).toEqual({
      ...{ polisId: NEXT, name: 'Второй поток' },
    });
    expect(byId.get(TASK)).toMatchObject({ person: vera, by: anna, polis });
    expect(mine).toHaveLength(3);
    expect(await readPerson(school, ANNA)).toMatchObject([
      { id: testUuid('next-anna'), person: anna },
    ]);
    expect(await readPerson(school, INNA)).toEqual([]);
    const input = { from: day, to: today, timeZone: 'UTC', personId: 'Вера' };
    const path = 'reports.listPersonReports';
    expectErr(await send(school, path, input, ANNA), 'INPUT_VALIDATION');
  });

  it('О36, О37: час итога — у компании потока; назвала Анна — прочёл гость', async () => {
    const { school } = await open();
    const ask = async () => {
      const input = { polisId: FLOW };
      const res = await school.ask('reports', 'getSummaryTime', input);
      return expectOk(res) as OutputOf<typeof GetSummaryTimeUcDef>;
    };
    const { company, ...before } = await ask();
    expect(company.name).toBe('Школа');
    expect(before).toEqual({ hour: 5, timeZone: 'Asia/Oral', next: at });
    const time = { hour: 19, timeZone: 'Asia/Almaty' };
    const set = (polisId: string, uuid: string) =>
      send(school, 'reports.setSummaryTime', { polisId, ...time }, uuid);
    expectErr(await set(company.polisId, VERA), 'ACCESS_DENIED');
    expectErr(await set(FLOW, ANNA), 'COMPANY_DAY_NOT_COMPANY');
    expect(expectOk(await set(company.polisId, ANNA))).toEqual({});
    expect(await ask()).toEqual({
      ...{ company, ...time, named: { by: anna, at }, next: at },
    });
    expectErr(await set(company.polisId, ANNA), 'COMPANY_DAY_TIME_SAME');
  });

  it('О84, О87: метку ставят школа без человека и Анна; действует ближайшая, прочёл гость', async () => {
    const { school, alien } = await open();
    const set = (app: App, input: object, uuid?: string) =>
      send(app, 'reports.setReportingMark', input, uuid);
    const get = async (input: object) =>
      expectOk(await school.ask('reports', 'getReportingMark', input));
    expect(await get({ goalId: GOAL })).toEqual({});
    const flow = { polisId: FLOW, mark: 'auto' };
    expectErr(await set(alien, flow), 'POLIS_OWNER_APP_OTHER');
    expectErr(await set(school, flow, VERA), 'ACCESS_DENIED');
    expect(expectOk(await set(school, flow))).toEqual({});
    const outer = { active: { mark: 'auto', polis, app: SCHOOL, at } };
    expect(await get({ goalId: GOAL })).toEqual(outer);
    const own = { goalId: GOAL, mark: 'sensitive' };
    expectOk(await set(school, own, ANNA));
    expect(await get({ goalId: GOAL })).toEqual({
      active: { mark: 'sensitive', polis, goal, by: anna, at },
    });
    expectOk(await set(school, { ...own, mark: null }, ANNA));
    expect(await get({ goalId: GOAL })).toEqual(outer);
  });

  it('неверный вход и незнакомая цель — отказ с кодом', async () => {
    const { school } = await open();
    const days = { from: day, to: today, timeZone: 'Asia/Oral' };
    const ask = (input: object) =>
      send(school, 'reports.listReports', { ...days, ...input }, ANNA);
    expectErr(await ask({}), 'INPUT_VALIDATION');
    const zone = { polisId: FLOW, timeZone: 'Asia/Uralsk' };
    expectErr(await ask(zone), 'INPUT_VALIDATION');
    expectErr(await ask({ goalId: testUuid('no') }), 'PROJECT_NOT_FOUND');
  });
});

describe('отчётность: работа с агентом', () => {
  const MINUTE = 60_000;
  const SITE = 'Сайт';
  /** Позже начала стадии: раньше её — работа «без стадии». */
  const start = TEST_NOW + MINUTE;
  const place = { polisId: testUuid('school'), name: 'Школа' };

  /** Цель «Сайт» со стадией и работа Веры по ней — приёмом сессии. */
  const recorded = async () => {
    const people = [anna, vera].map(({ personId: uuid, name }, at) =>
      person({ uuid, name, telegramId: 1 + at }),
    );
    service = new LiveService(dir().path, { people });
    const live = service.act.bind(service);
    const school = { name: place.name, leaderId: ANNA, basis: 'Пример' };
    const made = await live(ANNA, 'registerPolis', school);
    const { polisId } = made as { polisId: string };
    const member = { polisId, personId: VERA, voice: false, basis: 'Набор' };
    await live(ANNA, 'acceptMember', member);
    const plan = { projectId: GOAL, polisId, name: SITE, result: 'Работает' };
    const goal = { ...plan, managerId: ANNA };
    await live(ANNA, 'createProject', goal, 'projects');
    const stage = { name: 'Форма', result: 'Готово', check: 'Посмотреть' };
    const first = { projectId: GOAL, stage: 1 };
    const add = { projectId: GOAL, ...stage };
    await live(ANNA, 'addStage', add, 'projects');
    await live(ANNA, 'startStage', first, 'projects');

    const row = (minute: number, fields: object) =>
      `${JSON.stringify({
        ...{ uuid: `строка-${minute}`, cwd: '/w/site' },
        timestamp: new Date(start + minute * MINUTE).toISOString(),
        ...fields,
      })}\n`;
    const human = { type: 'user', origin: { kind: 'human' } };
    const input = { file_path: '/w/site/a.ts' };
    const content = [{ type: 'tool_use', name: 'Edit', input }];
    const text = [
      row(0, { ...human, message: { content: 'сделай форму' } }),
      row(10, { type: 'assistant', message: { content } }),
      row(11, { ...human, message: { content: 'спасибо' } }),
    ].join('');
    const part = {
      ...{ agent: 'claude-code', session: 's-1', file: 's-1.jsonl' },
      ...{ from: 0, text },
      projects: [{ dir: '/w/site', project: `${place.name}/${SITE}` }],
    };
    await live(VERA, 'acceptSessionPart', part, 'artifacts');
    service.setNow(TEST_NOW + 60 * MINUTE);
    await service.recordWork();
    const app = consumer({ url: service.url, app: SCHOOL });
    return { app, polisId, service };
  };
  const endedAt = start + 10 * MINUTE;
  const { phrase, ...about } = TOLD;
  const stage = { stage: 1, name: 'Форма' };
  const entry = {
    ...{ kind: 'work', id: expect.any(String), at: endedAt },
    ...{ day: new Date(endedAt).toISOString().slice(0, 10), person: vera },
    goal: { projectId: GOAL, name: SITE },
  };

  it('по сети: запись целиком, по цели и по полису; скрыли — слов нет, след остался', async () => {
    const { app, polisId, service } = await recorded();
    const polis = { ...place, polisId };
    const [found, ...rest] = await read(app, { goalId: GOAL });
    expect(rest).toEqual([]);
    expect(found).toEqual({
      ...{ ...entry, polis },
      ...{ work: { recordedAt: at, ...about, stage } },
      words: { text: phrase, at },
    });
    expect(found?.work?.recordedAt).toBeGreaterThan(endedAt);
    expect(await read(app, { polisId })).toEqual([found as Entry]);
    expect(await readPerson(app, VERA)).toEqual([found as Entry]);
    expect(await readPerson(app, ANNA)).toEqual([]);

    const hide = { workId: found?.id as string };
    await service.act(VERA, 'hideWork', hide, 'labor');
    expect(await read(app, { goalId: GOAL })).toEqual([
      {
        ...{ ...entry, polis, erasedAt: at },
        work: { recordedAt: found?.work?.recordedAt, stage },
      } as Entry,
    ]);
  });

  it('в памяти: запись примера — та же', async () => {
    const { polisId } = place;
    const id = testUuid('work');
    const site = project({
      ...{ projectId: GOAL, polisId, name: SITE, result: 'Работает' },
      manager: ANNA,
      stages: [
        {
          ...{ name: 'Форма', result: 'Готово', check: 'Посмотреть' },
          state: 'started',
        },
      ],
      work: [
        { workId: id, person: VERA, at: start, minutes: 10, ...TOLD, stage: 1 },
      ],
    });
    const app = consumer({ companies, projects: [site], app: SCHOOL });
    const known = {
      ...{ ...entry, id, polis: place },
      ...{ work: { recordedAt: at, ...about, stage } },
      words: { text: phrase, at },
    };
    expect(await read(app, { goalId: GOAL })).toEqual([known]);
    expect(await read(app, { polisId })).toEqual([known]);
    expect(await readPerson(app, VERA)).toEqual([known]);
    expect(await readPerson(app, ANNA)).toEqual([]);
  });
});

describe('итог дня', () => {
  const HOUR = 3_600_000;
  /** Полдень 11 января по Asia/Oral; граница — в 5:00. */
  const NOON = Date.UTC(2027, 0, 11, 7);
  const days = { from: '2027-01-11', to: '2027-01-11' };
  const list = async (app: App, place: object) =>
    expectOk(
      await send(app, 'reports.listDaySummaries', { ...days, ...place }),
    ) as OutputOf<typeof ListDaySummariesUcDef>;

  it('живой сервис: школа прислала — итог потока и компании, записи по id', async () => {
    const { school } = await onService();
    if (!service) throw new Error('сервиса нет');
    service.setNow(NOON);
    await service.collectDays();
    const text = 'Группа разобрала макеты';
    const told = { reportId: REPORT, polisId: FLOW, day: days.from, text };
    await act(school, 'reports.recordAppReport', { ...told, minutes: 90 });
    service.setNow(NOON + 24 * HOUR);
    await service.collectDays();

    const { summaries, upTo } = await list(school, { polisId: FLOW });
    expect(upTo).toBe(NOON + 17 * HOUR);
    expect(summaries).toMatchObject([
      {
        ...{ polis, day: days.from, words: { text }, made: 'app', missed: 0 },
        minutes: 90,
      },
    ]);
    const about = { summaryId: summaries[0]?.id };
    const said = await act(school, 'reports.listSummaryEntries', about);
    expect(said).toMatchObject({
      entered: [{ kind: 'report', id: REPORT, words: { text } }],
      missed: [],
    });
  });

  it('в памяти: итогов не собирают — ответ пустой; отказы те же', async () => {
    const { school } = await inMemory();
    expect(await list(school, { goalId: GOAL })).toEqual({ summaries: [] });
    const path = 'reports.listDaySummaries';
    const alien = { ...days, polisId: testUuid('нет') };
    expectErr(await send(school, path, alien), 'POLIS_NOT_FOUND');
    const nothing = { summaryId: testUuid('нет') };
    const res = await send(school, 'reports.listSummaryEntries', nothing);
    expectErr(res, 'DAY_SUMMARY_NOT_FOUND');
  });
});
