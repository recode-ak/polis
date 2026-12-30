import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PolisAppDef } from '@polis/domain';
import { Glob } from 'bun';
import { type Identified, ok } from 'dmg-core';
import {
  ApiApp,
  EventSubscriber,
  FeedReader,
  InProcEventBus,
  JsonFile,
  MemoryFeed,
  type Published,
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
import { ProjectNoticeEvents, TaskNoticeEvents } from './projects';
import { RoundNoticeEvents } from './questionnaires';
import { CompanyDayNoticeEvents } from './reports';

// Готовый издатель: с чужим именем или без модуля приложение не получило бы ни
// одной вести, и молча.

const [ANNA, VERA] = [testUuid(1), testUuid(2)];
const SCHOOL = 'open-school';
const dir = useTempDir('open-polis-events-');

it('настоящий FeedReader с ним получает весть от сервиса, и ровно свою', async () => {
  const feed = new MemoryFeed({ clock: Date.now });
  const people = [ANNA, VERA].map((uuid, at) =>
    person({ uuid, name: `Человек ${at}`, telegramId: at + 1 }),
  );
  const service = new LiveService(dir().path, { people }, feed);
  const source = { url: service.url, app: SCHOOL };
  const { app } = testAppContext();
  const logger = new MemoryLogger();
  const context = { ...app, logger, bus: new InProcEventBus(logger) };
  const api = new ApiApp<Identified>(context, [
    polis(source),
    projects(source),
  ]);
  const heard: object[] = [];
  const subscriber = new EventSubscriber(context, 'bot');
  subscriber.on(TaskNoticeEvents.opened, async ({ payload }) => {
    heard.push(payload);
  });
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
  try {
    await reader.catchUp();
    const about = { leaderId: ANNA, basis: 'Пример' };
    const own = { name: 'Школа', ownerApp: SCHOOL, ...about };
    const alien = { name: 'Мастерская', ownerApp: 'u7-dev', ...about };
    const task = { kind: 'review', key: 'k1', refs: {}, text: 'Заявка' };
    const open = async (polisOf: typeof own, by: string) => {
      const made = await service.act(ANNA, 'registerPolis', polisOf);
      const { polisId } = made as { polisId: string };
      const input = { ...task, polisId, personIds: [VERA] };
      const sender = consumer({ url: service.url, app: by });
      const res = await sender.alone('projects', 'openAppTask', input);
      return { ...(expectOk(res) as { taskId: string }), polisId };
    };
    const { taskId, polisId } = await open(own, SCHOOL);
    await open(alien, 'u7-dev');
    await reader.catchUp();

    const { text: _, ...marks } = task;
    expect(heard).toEqual([
      { app: SCHOOL, taskId, polisId, personId: VERA, ...marks },
    ]);
  } finally {
    subscriber.close();
    await service.down();
  }
});

it('каждая весть сервиса — из модуля издателя', () => {
  const noticesOf = (modules: Published['modules']) =>
    modules
      .flatMap(({ aggregates }) => aggregates)
      .flatMap(({ events }) => Object.values(events))
      .filter(({ exposed }) => exposed)
      .map(({ name }) => name)
      .sort();
  const given = noticesOf(polisEvents.modules);

  // Весь сервис, а не список здесь: новый модуль с вестями попадёт сюда сам.
  // Модули соседей — не наши вести.
  const own = PolisAppDef.modules.filter(({ external }) => !external);
  expect(given).toEqual(noticesOf(own));
  const groups = [
    TaskNoticeEvents,
    ProjectNoticeEvents,
    CompanyDayNoticeEvents,
    RoundNoticeEvents,
  ];
  const named = groups.flatMap((group) => Object.values(group));
  expect(given).toEqual(
    expect.arrayContaining(named.map(({ name }) => name as string)),
  );
});

it('гайды берут его готовым, а не пишут имя руками', () => {
  const guides = join(import.meta.dir, '../../docs/guides');
  const texts = [...new Glob('connect*.md').scanSync(guides)].map((name) =>
    readFileSync(join(guides, name), 'utf8'),
  );

  expect(texts.filter((text) => text.includes('...polisEvents'))).not.toEqual(
    [],
  );
  expect(texts.filter((text) => /name: 'polis'/.test(text))).toEqual([]);
});
