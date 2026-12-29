import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Identified, Trace, UserCaller } from 'dmg-core';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from './app';

// Ловушки — приложение целиком, данные на диске. Каждый шаг — новое
// приложение, как новый процесс.

const dir = useTempDir('app-traps-');
const T0 = Date.UTC(2026, 11, 29);
const [ANNA, OLEG] = [testUuid('anna'), testUuid('oleg')];
const people = [
  person({ uuid: ANNA, name: 'Анна', telegramId: 1001 }),
  person({ uuid: OLEG, name: 'Олег', telegramId: 1002 }),
];

const send = (uc: string, input: object, personId = ANNA) =>
  new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => T0 },
  ).dispatchByName(
    ...(['traps', { uc, input }] as const),
    new UserCaller<Identified>({ uuid: personId }) as never,
    Trace.fromRequest({ requestId: crypto.randomUUID() }),
  );
const act = async <T = object>(uc: string, input: object, personId = ANNA) =>
  expectOk(await send(uc, input, personId)) as T;

/** Файлы каталога данных, где лежит этот текст, — и журнал операций. */
const keeping = (text: string) =>
  readdirSync(dir().path, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => readFileSync(path).includes(text))
    .map((path) => path.slice(dir().path.length + 1));

/** Состояния без сжатия: в файле базы слов так не увидеть. */
const unpacked = () => {
  const db = new Database(dir().file('traps.db'), { readonly: true });
  const rows = db
    .query<{ state: Uint8Array<ArrayBuffer> }, []>('SELECT state FROM trap')
    .all();
  db.close();
  return rows
    .map(({ state }) => Buffer.from(Bun.zstdDecompressSync(state)).toString())
    .join('\n');
};

describe('App: ловушки', () => {
  it('записал один — нашёл, поправил и убрал другой; база появляется с первой записью', async () => {
    const text = 'bash: bun: command not found';
    expect(await act<object[]>('findTraps', { text })).toEqual([]);
    expect(existsSync(dir().file('traps.db'))).toBe(false);

    const words = { title: 'bun по ssh', cause: 'PATH', fix: 'полный путь' };
    const said = { ...words, symptoms: [text] };
    const { no } = await act<{ no: string }>('recordTrap', said);
    const found = await act('findTraps', { text }, OLEG);
    expect(found).toEqual([{ no, title: words.title, fix: words.fix }]);
    expectErr(await send('recordTrap', said, OLEG), 'TRAP_SIMILAR');

    await act('editTrap', { no, fix: 'export PATH' }, OLEG);
    expect(await act('openTrap', { no })).toMatchObject({
      fix: 'export PATH',
      recorded: { by: { name: 'Анна' } },
      edited: { by: { name: 'Олег' } },
      opened: 1,
    });
    await act('outdateTrap', { no, why: 'починили' }, OLEG);
    expect(await act('findTraps', { text })).toEqual([]);
  });

  it('ключа и текста поиска нет нигде, и в oplog/', async () => {
    const key = `ghp_${'a1B2c3D4e5'.repeat(4)}`;
    const words = {
      title: 'приметный заголовок',
      cause: 'приметная причина',
      fix: 'приметное решение',
    };
    const symptoms = [`приметный симптом ${key}`];
    const { no } = await act<{ no: string }>('recordTrap', {
      ...{ ...words, symptoms },
    });
    await act('findTraps', { text: `искомое ${key}` });
    await act('editTrap', { no, cause: `приметная правка ${key}` });
    await act('outdateTrap', { no, why: `приметный повод ${key}` });
    const long = `приметный ${'длинный '.repeat(100)}`;
    const refused = await send('editTrap', { no, title: long });
    expectErr(refused, 'INPUT_VALIDATION');

    const kept = unpacked();
    expect(kept).toContain('приметная правка');
    expect(kept).not.toContain(key);
    for (const word of [key, 'искомое', 'длинный']) {
      expect(keeping(word)).toEqual([]);
    }
    // Журнал пишется: в нём и очищенные слова — что было до правки, видно там.
    expect(keeping('приметная причина')).toEqual(['oplog/2026-12-29.jsonl']);
  });
});
