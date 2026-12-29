import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import { existsSync, writeFileSync } from 'node:fs';
import {
  ProjectDirs,
  SessionAr,
  SessionPart,
  type SessionSource,
} from '@polis/domain/artifacts';
import { VersionConflict } from 'dmg-core/app';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import { sessionRow } from '../session/session.fixture';
import type { SessionRepo } from '../session/session.repo';
import { SessionRepoFake } from '../session/session.repo.fake';
import { SessionSqliteRepo } from './session.sqlite-repo';

// `RepoContract` знает только JSON-файл: его сценарии С-1…С-6 — здесь свои.

const T0 = Date.UTC(2027, 0, 11);
const [U1, U2] = [testUuid(1), testUuid(2)];
const [ANN, OLEG] = [testUuid('ann'), testUuid('oleg')];
const WORDS = 'починил вход на главной';

const dir = useTempDir('session-repo-');
const file = () => dir().file('artifacts.db');

const fresh = (uuid: string, source: Partial<SessionSource> = {}) =>
  expectOk(
    SessionAr.create(
      { uuid, personId: ANN, agent: 'claude-code', session: uuid, ...source },
      T0,
    ),
  );

const dirs = new ProjectDirs(
  [{ dir: '/w', project: 'studio/r' }],
  [{ address: 'studio/r', projectId: testUuid('project') }],
);

/** Сессия приняла ходы, начатые этими строками, — новым файлом. */
const accept = (session: SessionAr, ...names: string[]) => {
  const lines = [...names, 'открытый'].map((line, offset) => ({
    offset,
    line,
    at: T0,
    reply: { source: 'human', text: WORDS } as const,
    answers: [],
    actions: [{ path: '/w/a.ts', kind: 'edit' } as const],
  }));
  const read = { lines, end: lines.length, broken: [], launch: '/w' };
  const part = new SessionPart({
    agent: 'claude-code',
    file: `${names.join('-')}.jsonl`,
    from: 0,
    read,
    dirs,
  });
  expectOk(session.accept(part, [], T0));
  return session;
};
const key = (line: string) => `claude-code:${line}:${T0}`;

/** Сессия, как её прочли из базы. */
const read = async (repo: SessionRepo, uuid = U1) =>
  (await repo.findById(uuid)) as SessionAr;

const conflict = (saving: Promise<void>) =>
  expect(saving).rejects.toBeInstanceOf(VersionConflict);

describe('SessionSqliteRepo: версия', () => {
  it('новая пишется и читается той же; нет её — undefined', async () => {
    const repo = new SessionSqliteRepo(file());
    expect(await repo.findById(U1)).toBeUndefined();
    const ar = accept(fresh(U1), 'a');
    await repo.save(ar);
    const reopened = new SessionSqliteRepo(file());
    expect((await read(reopened)).snapshot()).toEqual(ar.snapshot());
    expect(await repo.findById(U2)).toBeUndefined();
  });

  it('номер или сама сессия заняты — конфликт, прежняя цела', async () => {
    const repo = new SessionSqliteRepo(file());
    const ar = accept(fresh(U1), 'a');
    await repo.save(ar);
    await conflict(repo.save(fresh(U1, { session: 'other' })));
    await conflict(repo.save(accept(fresh(U2, { session: U1 }), 'b')));
    expect((await read(repo)).snapshot()).toEqual(ar.snapshot());
    expect(await repo.findById(U2)).toBeUndefined();
    expect(await repo.findByTurns([key('b')])).toEqual([]);
  });

  it('прочитанная раньше чужой записи — конфликт; версия та — замена, соседняя на месте', async () => {
    const repo = new SessionSqliteRepo(file());
    await repo.save(accept(fresh(U2), 'z'));
    await repo.save(fresh(U1));
    const [mine, stale] = [await read(repo), await read(repo)];
    await repo.save(accept(mine, 'a'));
    await conflict(repo.save(accept(stale, 'b')));
    expect((await read(repo)).turnKeys()).toEqual([key('a')]);
    expect((await read(repo, U2)).turnKeys()).toEqual([key('z')]);
  });

  it('восстановленной, которой в базе нет, — конфликт', async () => {
    const other = new SessionSqliteRepo(dir().file('other.db'));
    await other.save(fresh(U1));
    const repo = new SessionSqliteRepo(file());
    await conflict(repo.save(accept(await read(other), 'a')));
    expect(await repo.findById(U1)).toBeUndefined();
  });

  it('два соединения сверили версию и пишут разом — проходит одно', async () => {
    const [one, two] = [file(), file()].map((f) => new SessionSqliteRepo(f));
    if (!one || !two) throw new Error('нет соединений');
    await one.save(fresh(U1));
    const ars = [
      accept(await read(one), 'a'),
      accept(await read(two), 'b'),
    ] as const;
    // Оба читают версию до того, как первый запишет: ловит уже сам запрос.
    const done = await Promise.allSettled([one.save(ars[0]), two.save(ars[1])]);
    expect(done.map(({ status }) => status)).toEqual(['fulfilled', 'rejected']);
    expect((done[1] as PromiseRejectedResult).reason).toBeInstanceOf(
      VersionConflict,
    );
    expect(await one.findByTurns([key('b')])).toEqual([]);
  });
});

describe('SessionSqliteRepo: на диске', () => {
  it('состояние сжато: в файле слов не видно, распакованное их содержит', async () => {
    const repo = new SessionSqliteRepo(file());
    await repo.save(accept(fresh(U1), 'a'));
    const bytes = await Bun.file(file()).bytes();
    expect(Buffer.from(bytes).includes(WORDS)).toBe(false);
    const db = new Database(file(), { readonly: true });
    const saved = db.query('SELECT state FROM session').get() as {
      state: Uint8Array<ArrayBuffer>;
    };
    expect(Bun.zstdDecompressSync(saved.state).toString()).toContain(WORDS);
  });

  it('стёртое из состояния не остаётся ни в базе, ни рядом', async () => {
    const repo = new SessionSqliteRepo(file());
    await repo.save(accept(fresh(U1), 'a'));
    const row = (await read(repo)).snapshot();
    // Случайное не сжимается: занимает много страниц, и освободятся они все.
    const long = Buffer.from(
      crypto.getRandomValues(new Uint8Array(40_000)),
    ).toString('base64');
    const turns = row.turns.map((turn) => ({ ...turn, answers: [long] }));
    await repo.save(SessionAr.restore({ ...row, turns }));
    const db = new Database(file(), { readonly: true });
    const { state } = db.query('SELECT state FROM session').get() as {
      state: Uint8Array;
    };
    db.close();

    await repo.save(SessionAr.restore({ ...row, turns: [] }));

    const names = [...new Bun.Glob('*').scanSync(dir().path)];
    expect(names).toEqual(['artifacts.db']);
    const bytes = Buffer.from(await Bun.file(file()).bytes());
    const pieces = Array.from(
      { length: Math.floor(state.length / 64) },
      (_, i) => state.subarray(i * 64, i * 64 + 64),
    );
    expect(pieces.length).toBeGreaterThan(400);
    expect(pieces.filter((piece) => bytes.includes(piece))).toEqual([]);
  });

  it('чтение каталога и базы не заводит', async () => {
    const repo = new SessionSqliteRepo(dir().file('нет/artifacts.db'));
    expect(await repo.findById(U1)).toBeUndefined();
    expect(await repo.findByTurns([key('a')])).toEqual([]);
    expect(await repo.findToParse(T0)).toEqual([]);
    expect(await repo.findUnrecorded()).toEqual([]);
    expect(await repo.findInFlight([U1])).toEqual([]);
    expect(await repo.findTold(U1, T0)).toEqual([]);
    expect(existsSync(dir().file('нет'))).toBe(false);
  });

  it('база занята другим процессом — запись ждёт его', async () => {
    const repo = new SessionSqliteRepo(file());
    await repo.save(fresh(U1));
    const script = `
      const { Database } = require('bun:sqlite');
      const db = new Database(${JSON.stringify(file())});
      db.run('BEGIN EXCLUSIVE');
      console.log('занято');
      Bun.sleepSync(300);
      db.run('COMMIT');`;
    const busy = Bun.spawn(['bun', '-e', script], { stdout: 'pipe' });
    await busy.stdout.getReader().read();
    await repo.save(fresh(U2));
    expect(await repo.findById(U2)).toBeDefined();
    await busy.exited;
  });

  it('запись не прочесть — ошибка называет сессию и поле, но не слова', async () => {
    const repo = new SessionSqliteRepo(file());
    await repo.save(accept(fresh(U1), 'a'));
    const failure = async (state: Uint8Array) => {
      new Database(file()).run('UPDATE session SET state = ?', [state]);
      const error = await repo.findById(U1).then(
        () => new Error('прочлась'),
        (reason: Error) => reason,
      );
      return Bun.inspect(error);
    };
    const zip = (json: string) => Bun.zstdCompressSync(json);
    const row = { ...(await read(repo)).snapshot(), files: WORDS };

    const wrong = await failure(zip(JSON.stringify({ ...row, [WORDS]: 1 })));
    expect(wrong).toContain(U1);
    expect(wrong).toContain('files');
    expect(wrong).not.toContain(WORDS);
    for (const state of [zip(`{"a": ${WORDS}`), Buffer.from(WORDS)]) {
      const broken = await failure(state);
      expect(broken).toContain(U1);
      expect(broken).not.toMatch(/починил/);
    }
  });

  it('файл — не база: чтение и запись бросают', async () => {
    writeFileSync(file(), 'не база, а что-то ещё'.repeat(100));
    const repo = new SessionSqliteRepo(file());
    await expect(repo.findById(U1)).rejects.toThrow();
    await expect(repo.save(fresh(U1))).rejects.toThrow();
  });
});

describe('SessionSqliteRepo: проверка всех записей', () => {
  /** Две записи; вторую подменяют: проверка должна дойти и до неё. */
  const two = async (state?: Uint8Array) => {
    const repo = new SessionSqliteRepo(file());
    await repo.save(accept(fresh(U1), 'a'));
    await repo.save(accept(fresh(U2), 'b'));
    if (state) {
      new Database(file()).run('UPDATE session SET state = ? WHERE uuid = ?', [
        state,
        U2,
      ]);
    }
    return repo;
  };
  const failure = (repo: SessionSqliteRepo) =>
    repo.checkRecords().then(
      () => 'прочлись',
      (reason: Error) => Bun.inspect(reason),
    );

  it('база есть — прочитаны все записи', async () => {
    await two();
    expect(await new SessionSqliteRepo(file()).checkRecords()).toBe(2);
  });

  it('базы нет — ноль, и она не появляется', async () => {
    const repo = new SessionSqliteRepo(file());
    expect(await repo.checkRecords()).toBe(0);
    expect(existsSync(file())).toBe(false);
  });

  it('запись повреждена — отказ называет её, но не слова', async () => {
    const said = await failure(await two(Buffer.from(WORDS)));
    expect(said).toContain(U2);
    expect(said).toContain('запись повреждена');
    expect(said).not.toContain(WORDS);
  });

  it('запись не по схеме — отказ называет поле, но не слова', async () => {
    const row = { ...accept(fresh(U2), 'b').snapshot(), files: WORDS };
    const state = Bun.zstdCompressSync(JSON.stringify(row));
    const said = await failure(await two(state));
    expect(said).toContain(U2);
    expect(said).toContain('не по схеме — files');
    expect(said).not.toContain(WORDS);
  });
});

describe.each([
  ['настоящий', () => new SessionSqliteRepo(file())],
  ['фейк', () => new SessionRepoFake()],
] as const)('SessionRepo, выборки: %s', (_name, create) => {
  it('findBySource: сходятся и человек, и сессия', async () => {
    const repo: SessionRepo = create();
    await repo.save(fresh(U1, { session: 's' }));
    await repo.save(fresh(U2, { session: 's', personId: OLEG }));
    const ask = async (part: Partial<SessionSource>) =>
      (
        await repo.findBySource({
          personId: OLEG,
          agent: 'claude-code',
          session: 's',
          ...part,
        })
      )?.uuid;
    expect(await ask({})).toBe(U2);
    expect(await ask({ personId: ANN })).toBe(U1);
    expect(await ask({ session: 'other' })).toBeUndefined();
  });

  it('findByTurns: сессии, где есть хоть один из ходов, — по разу', async () => {
    const repo: SessionRepo = create();
    await repo.save(accept(fresh(U1), 'a', 'b'));
    await repo.save(accept(fresh(U2), 'c'));
    const ask = async (...lines: string[]) =>
      (await repo.findByTurns(lines.map(key))).map(({ uuid }) => uuid);
    expect(await ask('a', 'b', 'x')).toEqual([U1]);
    expect((await ask('b', 'c')).toSorted()).toEqual([U1, U2].toSorted());
    expect(await ask('x')).toEqual([]);
    expect(await ask()).toEqual([]);
  });

  it('findToParse, findUnrecorded: по тому, чего сессия ждёт сейчас', async () => {
    const repo: SessionRepo = create();
    const quiet = T0 + 30 * 60_000;
    await repo.save(fresh(U2));
    await repo.save(accept(fresh(U1), 'a'));
    const ask = async (at = quiet) => [
      (await repo.findToParse(at)).map(({ uuid }) => uuid),
      (await repo.findUnrecorded()).map(({ uuid }) => uuid),
    ];
    /** Каждый шаг — над прочитанным: столбцы переписывает и замена. */
    const step = async (change: (ar: SessionAr) => unknown) => {
      const ar = await read(repo);
      change(ar);
      await repo.save(ar);
    };
    expect(await ask(quiet - 1)).toEqual([[], []]);
    expect(await ask()).toEqual([[U1], []]);

    const chunk = testUuid('chunk');
    await step((ar) => ar.cutChunks(() => chunk, quiet));
    expect(await ask()).toEqual([[U1], []]);
    await step((ar) => ar.postponed(chunk, quiet));
    expect(await ask()).toEqual([[], []]);
    expect(await ask(quiet + 60_000)).toEqual([[U1], []]);
    const text = { topic: 'Вход', phrase: 'Работает' };
    await step((ar) => ar.parsed(chunk, text, 'модель', quiet));
    expect(await ask(quiet * 2)).toEqual([[], [U1]]);
    await step((ar) => ar.recorded(chunk, quiet));
    expect(await ask(quiet * 2)).toEqual([[], []]);
  });

  it('findInFlight, findTold: по проекту — где идёт или ждёт и где модель назвала тему', async () => {
    const repo: SessionRepo = create();
    const [project, other] = [testUuid('project'), testUuid('other')];
    const save = async (name: string, projectId: string) => {
      const { uuid, files, turns, chunks } = sessionRow(name);
      const ar = fresh(uuid, { session: name });
      await repo.save(ar);
      const own = <T extends object>(items: T[]) =>
        items.map((item) => ({ ...item, projectId }));
      const [ours, parsed] = [own(turns), own(chunks)];
      await repo.save(
        SessionAr.restore({
          ...{ ...ar.snapshot(), files },
          ...{ turns: ours, chunks: parsed },
        }),
      );
    };
    await save('s', project);
    await save('t', other);
    const told = sessionRow('s').chunks[0]?.parsed?.at ?? 0;
    const ask = async (projectId = project, since = told) => [
      (await repo.findInFlight([projectId])).map(({ uuid }) => uuid),
      (await repo.findTold(projectId, since)).map(({ uuid }) => uuid),
    ];
    const [s, t] = [testUuid('s'), testUuid('t')];
    expect(await ask()).toEqual([[s], [s]]);
    expect(await ask(project, told + 1)).toEqual([[s], []]);
    expect(await ask(other)).toEqual([[t], [t]]);
    const either = await repo.findInFlight([project, other]);
    expect(new Set(either.map(({ uuid }) => uuid))).toEqual(new Set([s, t]));

    // Тема, названная раньше, поздней не заслоняет.
    const both = await read(repo, t);
    const [chunk] = both.snapshot().chunks;
    const older = { ...chunk, uuid: U2, parsed: { ...chunk?.parsed, at: 1 } };
    const chunks = [chunk, older] as never;
    await repo.save(SessionAr.restore({ ...both.snapshot(), chunks }));
    expect(await ask(other)).toEqual([[t], [t]]);

    const step = async (change: (ar: SessionAr) => unknown) => {
      const ar = await read(repo, s);
      change(ar);
      await repo.save(ar);
    };
    await step((ar) => ar.recorded(testUuid('s-work'), T0));
    expect(await ask()).toEqual([[], [s]]);
    await step((ar) => ar.erased(testUuid('s-work'), T0));
    expect(await ask()).toEqual([[], []]);
    expect(await ask(other)).toEqual([[t], [t]]);
  });
});
