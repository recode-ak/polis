import { afterEach, describe, expect, it } from 'bun:test';
import { type AnyModuleDef, type Identified, ok } from 'dmg-core';
import {
  ApiApp,
  EventSubscriber,
  FeedReader,
  InProcEventBus,
  JsonFile,
  MemoryFeed,
} from 'dmg-core/app';
import {
  expectOk,
  MemoryLogger,
  testAppContext,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { consumer } from './consumer.fixture';
import { polis, polisEvents, projects } from './index';
import { LiveService } from './live-service.fixture';
import {
  ProjectNoticeEvents,
  ProjectsModuleDef,
  TaskNoticeEvents,
} from './projects';
import { QuestionnairesModuleDef, RoundNoticeEvents } from './questionnaires';
import { CompanyDayNoticeEvents, ReportsModuleDef } from './reports';

// Вести соседям глазами приложения: что в договоре, что сервис в памяти о них
// молчит и как их кладёт тест самого приложения.

const [ANNA, VERA] = [testUuid(1), testUuid(2)];
const SCHOOL = 'open-school' as const;
const POLIS = testUuid('polis');

const dir = useTempDir('open-polis-notices-');
let service: LiveService | undefined;
afterEach(async () => {
  await service?.down();
  service = undefined;
});

const NAMES = [
  ...['closed', 'acceptorChanged'],
  ...['nestedAwaits', 'nestedBack', 'nestedClosed'],
].map((name) => `projects.project.${name}`);
const TASK_NAMES = ['opened', 'settled', 'refused'].map(
  (name) => `projects.task.${name}`,
);
const DAY_NAME = 'reports.companyDay.summaryReady';
const ROUND_NAME = 'questionnaires.round.closed';

it('в договоре открыты ровно вести, и слов людей в них нет', () => {
  const modules: AnyModuleDef[] = [
    ProjectsModuleDef,
    ReportsModuleDef,
    QuestionnairesModuleDef,
  ];
  const exposed = modules
    .flatMap(({ aggregates }) => aggregates)
    .flatMap(({ events }) => Object.values(events))
    .filter((event) => event.exposed);
  const names = exposed.map(({ name }) => name).sort();
  expect(names).toEqual([...NAMES, ...TASK_NAMES, DAY_NAME, ROUND_NAME].sort());
  const shared = [
    ...Object.values(ProjectNoticeEvents),
    ...Object.values(TaskNoticeEvents),
    ...Object.values(CompanyDayNoticeEvents),
    ...Object.values(RoundNoticeEvents),
  ];
  expect(shared.map(({ name }) => name as string).sort()).toEqual(names);
  for (const { payload } of shared) {
    const fields = Object.keys(payload.entries);
    expect(fields).toContain('app');
    expect(fields).not.toContain('text');
    expect(fields).not.toContain('reason');
  }
});

const onService = async () => {
  service = new LiveService(dir().path, {
    people: [
      person({ uuid: ANNA, name: 'Анна', telegramId: 1 }),
      person({ uuid: VERA, name: 'Вера', telegramId: 2 }),
    ],
  });
  const made = await service.act(ANNA, 'registerPolis', {
    ...{ name: 'Школа', leaderId: ANNA, basis: 'Пример', ownerApp: SCHOOL },
  });
  const { polisId } = made as { polisId: string };
  return { polisId, school: consumer({ url: service.url, app: SCHOOL }) };
};
const companies = [
  {
    ...{ polisId: POLIS, name: 'Школа', ownerApp: SCHOOL },
    leader: { personId: ANNA, name: 'Анна' },
    members: [{ personId: VERA, name: 'Вера', voice: false }],
  },
];
const inMemory = async () => ({
  polisId: POLIS,
  school: consumer({ companies, app: SCHOOL }),
});

describe.each([
  ['живой сервис', onService],
  ['в памяти', inMemory],
] as const)('%s: вести', (_, open) => {
  it('в историю и на шину приложения не попадают; quiet принят', async () => {
    const { polisId, school } = await open();
    const review = { kind: 'review', key: 'k1', refs: {}, text: 'Заявка' };
    const input = { ...review, polisId, personIds: [VERA], quiet: true };
    const said = expectOk(await school.alone('projects', 'openAppTask', input));
    const { taskId } = said as { taskId: string };
    expect(said).toEqual({ taskId, openedFor: [VERA] });
    const { quiet: _, ...loud } = input;
    const more = { ...loud, personIds: [VERA, ANNA] };
    expectOk(await school.alone('projects', 'openAppTask', more));
    const end = { kind: 'review', key: 'k1', outcome: 'done' };
    expectOk(await school.alone('projects', 'closeAppTask', end));

    const { records } = expectOk(await school.history(taskId));
    expect(records.map(({ kind }) => kind).sort()).toEqual([
      'appChanged',
      'appClosed',
      'appOpened',
    ]);
    expect(school.published).toEqual([]);
  });
});

it('тест приложения кладёт весть через MemoryFeed: подписчик её получает, чужую — нет', async () => {
  const { app } = testAppContext();
  const logger = new MemoryLogger();
  const context = { ...app, logger, bus: new InProcEventBus(logger) };
  const source = { companies, app: SCHOOL };
  const api = new ApiApp<Identified>(context, [
    polis(source),
    projects(source),
  ]);
  const heard: object[] = [];
  const subscriber = new EventSubscriber(context, 'notifier');
  subscriber.on(TaskNoticeEvents.opened, async ({ payload }) => {
    heard.push(payload);
  });
  const feed = new MemoryFeed({ clock: Date.now, alive: ['polis'] });
  const reader = new FeedReader({
    ...{ app: SCHOOL, api, context, feed },
    publishers: [
      {
        ...polisEvents,
        progress: new JsonFile(dir().file('feed.json')),
        resync: async () => ok(),
      },
    ],
  });
  await reader.catchUp();

  const taskId = testUuid('task');
  const payload = { taskId, polisId: POLIS, personId: VERA };
  const put = (to: string) =>
    feed.put(
      'polis',
      {
        ...{ name: TaskNoticeEvents.opened.name, aggregateId: taskId },
        ...{ eventId: crypto.randomUUID(), occurredAt: 0 },
        ...{ correlationId: 'c-1', payload: { app: to, ...payload } },
        cause: { kind: 'request', requestId: 'r-1' },
      },
      { app: to },
    );
  await put('u7-dev');
  await put(SCHOOL);
  await reader.catchUp();
  subscriber.close();
  expect(heard).toEqual([{ app: SCHOOL, ...payload }]);
});
