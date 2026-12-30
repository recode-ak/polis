import { Database } from 'bun:sqlite';
import { beforeEach, describe, expect, it } from 'bun:test';
import { join } from 'node:path';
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

// Перенос прежних отзывов и анкет рядом с работающим сервисом: команда — свой
// процесс, замок каталога у них общий. Что она пишет, проверяют её тесты.

const SCRIPT = join(
  import.meta.dir,
  '../../../backend/questionnaires/src/from-school.ts',
);
const SCHOOL = 'open-school';
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const [LEADER, VERA] = [testUuid('nurbolat'), testUuid('vera')];
const people = [LEADER, VERA].map((uuid, at) =>
  person({ uuid, name: `Человек ${at}`, telegramId: 1001 + at }),
);
const dir = useTempDir('app-from-school-');
let now: number;
const open = () =>
  new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => now },
  );
const as = (uuid: string) => new UserCaller<Identified>({ uuid });
const alone = new SystemCaller<Identified>({
  ...{ module: 'groups', kind: 'job', name: 'sync' },
});
const act = async (path: string, input: object, by: Caller<Identified>) => {
  const [module = '', uc = ''] = path.split('.');
  const channel = { name: SCHOOL };
  const trace = Trace.fromRequest({ requestId: crypto.randomUUID(), channel });
  return expectOk(
    await open().dispatchByName(module, { uc, input }, by, trace),
  );
};

/** Анкета о себе: `more` — чем и когда кончилась, кого и что записали. */
const wish = (key: string, polisId: string, more: object) => ({
  ...{ roundId: testUuid(key), polisId, refs: {} },
  occasion: { kind: 'course-wish', key, label: 'Анкета курса' },
  sheets: [
    {
      code: 'course',
      parts: [
        {
          ...{ code: 'wish', about: 'self' },
          questions: [
            { code: 'why', text: 'Зачем?', kind: 'words' },
            { code: 'time', text: 'Когда?', kind: 'words' },
          ],
        },
      ],
    },
  ],
  ...more,
});
const askedOf = (key: string, more: object = {}) => ({
  asked: [
    {
      askedId: testUuid(`by-${key}`),
      personId: VERA,
      sheet: 'course',
      ...more,
    },
  ],
});
const saidOf = (key: string, more: object = {}) => {
  const said = { part: 'wish', question: 'why', said: { words: 'Учиться' } };
  return {
    answers: [
      {
        ...{ askedId: testUuid(`by-${key}`), ...more },
        said: [{ ...said, at: now - 2 * DAY }],
      },
    ],
  };
};
const KIND = 'questionnaire.complete';

/** Команда переноса: код выхода и что напечатала. */
const run = (...args: string[]) => {
  const child = Bun.spawn([process.execPath, SCRIPT, dir().path, ...args], {
    ...{ stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
  });
  const said = Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]).then(([code, out, err]) => ({ code, out, err }));
  return { child, said };
};
const TABLES = ['round', 'answer', 'asked', 'about', 'dmg_event'];
const dump = () => {
  const db = new Database(dir().file('questionnaires.db'), { readonly: true });
  const all = TABLES.map((name) => db.query(`SELECT * FROM "${name}"`).all());
  db.close();
  return all;
};
const tasks = () =>
  act('projects.listPersonTasks', { personId: VERA }, as(VERA));

/** Полис школы с новым кругом, прежняя задача Веры и файл переноса. */
let file: string;
beforeEach(async () => {
  now = Date.now();
  const about = { name: 'Школа', leaderId: LEADER, basis: 'так решили' };
  const own = { ...about, ownerApp: SCHOOL };
  const made = await act('polis.registerPolis', own, as(LEADER));
  const { polisId } = made as { polisId: string };
  const task = { kind: 'course.wish', text: 'Ответь', refs: {} };
  const fresh = wish('new', polisId, askedOf('new', { task }));
  await act('questionnaires.openRound', fresh, alone);
  const key = testUuid('by-going');
  const old = { kind: KIND, key, text: 'Закончи анкету', refs: {} };
  await act(
    'projects.openAppTask',
    { ...old, personIds: [VERA], polisId },
    alone,
  );
  const opened = { app: SCHOOL, openedAt: now - 3 * DAY };
  const rounds = [
    wish('done', polisId, {
      ...{ ...opened, ...askedOf('done') },
      ...saidOf('done', { finishedAt: now - DAY }),
      closed: { by: 'all', at: now - DAY },
    }),
    wish('going', polisId, {
      ...{ ...opened, ...askedOf('going', { task: { kind: KIND, key } }) },
      ...saidOf('going'),
    }),
  ];
  file = dir().file('rounds.json');
  await Bun.write(file, JSON.stringify({ rounds }));
});

describe('App: перенос рядом с сервисом', () => {
  it('каталог занят — ждёт; отпущен — записал', async () => {
    const before = dump();
    const held = await new DataLock(dir().path).run(async () => {
      const { child, said } = run(file);
      await Bun.sleep(1500);
      return ok({ said, exited: child.exitCode, rows: dump() });
    });
    const { said, exited, rows } = expectOk(held);
    expect(exited).toBeNull();
    expect(rows).toEqual(before);
    const { code, out, err } = await said;
    expect({ code, err }).toEqual({ code: 0, err: '' });
    expect(out).toStartWith('moved: 2\nskipped: 0\ndiffers: 0\n\nКругов: 2\n');
    expect(dump()).not.toEqual(before);
  });

  it('две минуты заданий и повтор — ни записи, ни задачи; отмена — как было', async () => {
    const [before, open0] = [dump(), await tasks()];
    expect(open0).toHaveLength(2);
    await run(file).said;
    const moved = dump();
    for (let minute = 0; minute < 3; minute++) {
      now += MINUTE;
      const { closeDueRounds } = await open().runJobs();
      expect(expectOk(closeDueRounds)).toEqual({ processed: 0, failed: 0 });
    }
    expect((await run(file).said).out).toStartWith('moved: 0\nskipped: 2\n');
    expect(dump()).toEqual(moved);
    expect(await tasks()).toEqual(open0);
    const undone = await run('--undo').said;
    expect(undone).toEqual({
      code: 0,
      out: 'removed: 2\ntouched: 0\n',
      err: '',
    });
    expect(dump()).toEqual(before);
  });

  it('идущую закончили в приложении — прежняя задача закрыта, отмены больше нет', async () => {
    await run(file).said;
    const going = { askedId: testUuid('by-going') };
    now += MINUTE;
    await act('questionnaires.finishAnswer', going, as(VERA));
    expect(await tasks()).toHaveLength(1);
    const { code, out } = await run('--undo').said;
    expect(code).toBe(1);
    expect(out).toBe(`removed: 0\ntouched: 1\n  ${testUuid('going')}\n`);
  });

  it('негодный файл — код 1, круг назван, слова не напечатаны', async () => {
    const all = await Bun.file(file).json();
    delete all.rounds[0].closed;
    await Bun.write(file, JSON.stringify(all));
    const before = dump();
    const { code, out, err } = await run(file).said;
    expect({ code, out }).toEqual({ code: 1, out: '' });
    expect(err).toContain(testUuid('done'));
    expect(err).not.toContain('Учиться');
    expect(dump()).toEqual(before);
  });
});
