import { Database } from 'bun:sqlite';
import { afterEach, describe, expect, it, jest } from 'bun:test';
import {
  type Caller,
  type Identified,
  ok,
  SystemCaller,
  Trace,
  UserCaller,
} from 'dmg-core';
import {
  AwaitingBus,
  expectOk,
  MemoryLogger,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from './app';
import { DataLock } from './data-lock';

// Конец кругов в приложении целиком: настоящие «Проекты», настоящий замок
// каталога, модели нет. Что делает сам прогон, проверяют тесты задания.

const [LEADER, VERA] = [testUuid('nurbolat'), testUuid('vera')];
const SCHOOL = 'open-school';
const MINUTE = 60_000;
const T0 = Date.UTC(2027, 0, 11, 9);

const dir = useTempDir('app-close-rounds-');
let now = T0;
afterEach(() => {
  jest.useRealTimers();
  now = T0;
});

const people = [LEADER, VERA].map((uuid, at) =>
  person({ uuid, name: `Человек ${at}`, telegramId: 1001 + at }),
);
type Model = { url: string; name: string; key: string };
const open = (model?: Model) =>
  new App(
    {
      ...{ mode: 'test', dataDir: dir().path, users: { people } },
      ...(model && { model }),
    },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => now },
  );
const act = async (
  app: App,
  path: string,
  input: object,
  by: Caller<Identified>,
) => {
  const [module = '', uc = ''] = path.split('.');
  const channel = { name: SCHOOL };
  const trace = Trace.fromRequest({ requestId: crypto.randomUUID(), channel });
  return expectOk(await app.dispatchByName(module, { uc, input }, by, trace));
};
const leader = new UserCaller<Identified>({ uuid: LEADER });
const alone = new SystemCaller<Identified>({
  ...{ module: 'groups', kind: 'job', name: 'sync' },
});

/** Полис школы и столько кругов, каждый — Вере, до `T0 + MINUTE`. */
async function withRounds(count: number, model?: Model): Promise<App> {
  const app = open(model);
  const about = { name: 'Школа', leaderId: LEADER, basis: 'так решили' };
  const own = { ...about, ownerApp: SCHOOL };
  const made = await act(app, 'polis.registerPolis', own, leader);
  const { polisId } = made as { polisId: string };
  const words = { code: 'case', text: 'Что было?', kind: 'words' };
  for (let at = 0; at < count; at++) {
    const round = {
      ...{ roundId: testUuid(`round-${at}`), polisId, refs: {} },
      occasion: { kind: 'week', key: `w${at}`, label: `Неделя ${at}` },
      expiresAt: T0 + MINUTE,
      sheets: [
        {
          code: 'one',
          parts: [{ code: 'week', about: 'occasion', questions: [words] }],
        },
      ],
      asked: [
        {
          ...{ askedId: testUuid(`by-${at}`), personId: VERA, sheet: 'one' },
          task: { kind: 'round.week', text: 'О неделе', refs: {} },
        },
      ],
    };
    await act(app, 'questionnaires.openRound', round, alone);
  }
  return app;
}
const tasks = async (app: App) => {
  const input = { personId: VERA };
  const path = 'projects.listPersonTasks';
  return (await act(app, path, input, leader)) as unknown as object[];
};
/** Сколько концов записано. */
const closedRounds = () => {
  const db = new Database(dir().file('questionnaires.db'), { readonly: true });
  const all = db.query('SELECT uuid FROM round WHERE closed IS NOT NULL').all();
  db.close();
  return all.length;
};
const until = async (isDone: () => boolean | Promise<boolean>) => {
  const deadline = performance.now() + 10_000;
  while (!(await isDone())) {
    if (performance.now() > deadline) throw new Error('не дождались');
    await Bun.sleep(1);
  }
};

describe('App: конец кругов', () => {
  it.each([
    ['модели нет', undefined],
    ['модель есть', { url: 'http://127.0.0.1:1', name: 'm', key: 'k' }],
  ])('%s — расписание кончает круг и снимает задачу', async (_name, model) => {
    const app = await withRounds(1, model);
    expect(app.hasModel).toBe(model !== undefined);
    expect(await tasks(app)).toHaveLength(1);
    jest.useFakeTimers();
    const stop = app.startJobs();
    // Планировщик взводит таймер, прочитав историю: ждём оборотами цикла.
    for (let i = 0; i < 100; i++) await Bun.file(dir().path).exists();
    now = T0 + MINUTE;
    jest.advanceTimersByTime(MINUTE);
    jest.useRealTimers();
    await until(() => closedRounds() === 1);
    // Остановка ждёт начатый прогон: задача снята, а не отстала.
    await stop();
    expect(await tasks(app)).toEqual([]);
  });

  it('каталог занят — круг не закрыт; отпущен — закрыт', async () => {
    const app = await withRounds(1);
    now = T0 + MINUTE;
    const held = await new DataLock(dir().path).run(async () => {
      const run = app.runJobs();
      await Bun.sleep(300);
      return ok({ run, closed: closedRounds() });
    });
    const { run, closed } = expectOk(held);
    expect(closed).toBe(0);
    const { closeDueRounds } = await run;
    expect(expectOk(closeDueRounds)).toEqual({ processed: 1, failed: 0 });
    expect(closedRounds()).toBe(1);
    expect(await tasks(app)).toEqual([]);
  });

  it('тридцать кругов с вышедшим сроком — команда человека ждёт не дольше одного', async () => {
    const app = await withRounds(30);
    now = T0 + MINUTE;
    const run = app.runJobs();
    await until(() => closedRounds() > 0);
    const before = closedRounds();
    const about = { name: 'Другая', leaderId: LEADER, basis: 'так решили' };
    // Как команда из другого процесса: замок у каталога один на всех.
    await act(open(), 'polis.registerPolis', about, leader);
    // Идущий круг и, если попытка пришлась на его конец, ещё один.
    expect(closedRounds() - before).toBeLessThanOrEqual(2);
    expect(closedRounds()).toBeLessThan(15);
    const { closeDueRounds } = await run;
    expect(expectOk(closeDueRounds)).toEqual({ processed: 30, failed: 0 });
    expect(await tasks(app)).toEqual([]);
  });
});
