// Соседи сервиса, общие для обеих версий: люди, шина и модель. Запускает run.sh.
import {
  ApiApp,
  CommandEndpoint,
  FeedEndpoint,
  MemoryFeed,
} from 'dmg-core/app';
import { MemoryLogger, testAppContext, testUuid } from 'dmg-core/testing';
import { person, users } from 'open-users/connect';
import { UserModuleDef } from '../../../../../platform/domain/src/user/contract';

const people = [
  person({ uuid: testUuid('anna'), name: 'Анна', telegramId: 1 }),
  person({ uuid: testUuid('oleg'), name: 'Олег', telegramId: 2 }),
];
const logger = new MemoryLogger();
const api = new ApiApp(testAppContext().app, [users({ people })]);
const entry = new CommandEndpoint(api, [UserModuleDef], logger);
const feed = new MemoryFeed({ clock: Date.now });
const bus = new FeedEndpoint({ feed, logger });
/** Молчат по слову пробы: копия людей и вести, что ждут отправки. */
const down = new Set<string>();

const on = (name: string, answer: (request: Request) => unknown) =>
  Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request) =>
      down.has(name)
        ? new Response('', { status: 503 })
        : (answer(request) as Response),
  }).url.origin;

const model = () => {
  const topic = { topic: 'Вход', phrase: 'Войти можно' };
  const content = JSON.stringify({
    ...topic,
    text: 'Вместе',
    people: [],
    drop: [],
  });
  return Response.json({ choices: [{ message: { content } }] });
};
const urls = {
  people: on('people', (request) => entry.handle(request)),
  feed: on('feed', (request) => bus.handle(request)),
  model: on('model', model),
  control: on('control', async (request) => {
    const { pathname } = new URL(request.url);
    const [, word = '', name = ''] = pathname.split('/');
    if (word === 'down') down.add(name);
    if (word === 'up') down.delete(name);
    const page = await feed.from('polis').read('u7-dev', null);
    const heard = page.kind === 'lost' ? [] : page.events;
    return Response.json(heard.map(({ envelope }) => envelope));
  }),
};
console.log(JSON.stringify(urls));
