import { afterEach, beforeEach, expect, it, jest } from 'bun:test';
import { mkdirSync, rmSync } from 'node:fs';
import { ListWorkUcDef } from '@polis/domain/labor/contract';
import { GuestCaller, UserCaller } from 'dmg-core';
import {
  AwaitingBus,
  expectOk,
  MemoryLogger,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from './app';

// Расписание: таймеры — поддельные, данные и модель — настоящие. Что делает
// сам проход, проверяют тесты заданий и приёмка в CLI.

const ANN = testUuid('ann');
const MINUTE = 60_000;
const T0 = Date.UTC(2027, 0, 11, 9);

const dir = useTempDir('app-jobs-');
/** Молчит, пока тест не отпустит. */
let asked: PromiseWithResolvers<void>;
let model: Bun.Server<undefined>;
beforeEach(() => {
  asked = Promise.withResolvers();
  model = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => {
      asked.resolve();
      return new Promise<Response>(() => {});
    },
  });
});
afterEach(async () => {
  jest.useRealTimers();
  await model.stop(true);
});

/**
 * Планировщик взводит таймер, прочитав историю. Под поддельными таймерами
 * стоят все часы процесса, поэтому ждём оборотами цикла событий.
 */
const settle = async () => {
  for (let i = 0; i < 100; i++) await Bun.file(dir().path).exists();
};

it('модель думает — запись другого куска её не ждёт; остановка — тоже', async () => {
  let now = T0;
  const app = new App(
    {
      mode: 'test',
      dataDir: dir().path,
      users: { people: [person({ uuid: ANN, name: 'Анна', telegramId: 1 })] },
      model: { url: `http://127.0.0.1:${model.port}`, name: 'm', key: 'k' },
    },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => now },
  );
  const act = async (module: string, uc: string, input: object) =>
    expectOk(
      await app.dispatchByName(
        module,
        { uc, input },
        new UserCaller({ uuid: ANN }),
        testTrace(),
      ),
    ) as Record<string, string>;
  const { polisId } = await act('polis', 'registerPolis', { name: 'u7' });
  const plan = { polisId, name: 'Портал', result: 'Есть', managerId: ANN };
  const { projectId = '' } = await act('projects', 'createProject', plan);
  const repo = 'host.test/u7/portal';
  await act('projects', 'connectRepo', { projectId, repo });
  /** Сессия с одной репликой; тронула файл — её отдадут модели. */
  const accept = (session: string, touched: boolean) => {
    const at = new Date(T0 - 60 * MINUTE).toISOString();
    const row = { cwd: '/w', timestamp: at };
    const edit = { file_path: '/w/a.ts' };
    const content = [{ type: 'tool_use', name: 'Edit', input: edit }];
    const rows = [
      {
        ...row,
        uuid: `${session}-1`,
        type: 'user',
        origin: { kind: 'human' },
        message: { content: 'сделай' },
      },
      { ...row, uuid: `${session}-2`, type: 'assistant', message: { content } },
      {
        ...row,
        uuid: `${session}-3`,
        type: 'user',
        origin: { kind: 'human' },
        message: { content: 'спасибо' },
      },
    ].filter((_, i) => touched || i !== 1);
    return act('artifacts', 'acceptSessionPart', {
      ...{ agent: 'claude-code', session, file: `${session}.jsonl`, from: 0 },
      text: rows.map((line) => `${JSON.stringify(line)}\n`).join(''),
      repos: [{ dir: '/w', repo }],
    });
  };
  // Готовый кусок, который ещё не записан: на месте базы был каталог.
  await accept('silent', false);
  now += 30 * MINUTE;
  mkdirSync(dir().file('labor.db'));
  await app.runJobs();
  rmSync(dir().file('labor.db'), { recursive: true });
  await accept('asked', true);
  now += 30 * MINUTE;

  jest.useFakeTimers();
  const stop = app.startJobs();
  await settle();
  // Срок пришёл обоим: сначала разбору, где модель замолчит, потом записи.
  jest.advanceTimersByTime(5 * MINUTE);
  jest.useRealTimers();
  await asked.promise;
  const works = async () =>
    expectOk(
      await app.dispatchByName(
        'labor',
        ListWorkUcDef.command({ projectId }),
        new GuestCaller(),
        testTrace(),
      ),
    );
  const until = performance.now() + 5_000;
  while ((await works()).length === 0 && performance.now() < until) {
    await Bun.sleep(10);
  }
  expect(await works()).toHaveLength(1);
  await stop();
});
