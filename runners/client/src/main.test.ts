import { afterEach, describe, expect, it } from 'bun:test';
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { useTempDir } from 'dmg-core/testing';
import { cleanOrigin, PolisClient } from './main';

// Клиент против настоящего приёма — runners/service/src/client.test.ts.

const LIMIT = 8 * 1024 * 1024;
const home = useTempDir('client-unit-');

describe('адрес origin без логина', () => {
  it.each([
    ['https://vera:t0ken@h.test/a/b.git', 'https://h.test/a/b.git'],
    ['https://t0ken@h.test/a/b.git', 'https://h.test/a/b.git'],
    ['https://vera:t@ken@h.test/a/b', 'https://h.test/a/b'],
    ['https://t0ken@h.test', 'https://h.test'],
    ['ssh://git@h.test:22/a/b', 'ssh://h.test:22/a/b'],
    ['vera@h.test:a/b.git', 'git@h.test:a/b.git'],
    ['https://h.test/a/b?token=x#y', 'https://h.test/a/b'],
    ['https://h.test/a/b#y', 'https://h.test/a/b'],
    ['git@h.test:a/b.git', 'git@h.test:a/b.git'],
    ['h.test/a/b', 'h.test/a/b'],
    ['https://h.test/a@b', 'https://h.test/a@b'],
    ['/srv/git/a.git', '/srv/git/a.git'],
    ['/srv/git/a@b.git', '/srv/git/a@b.git'],
    ['', ''],
  ])('%s → %s', (origin, clean) => {
    expect(cleanOrigin(origin)).toBe(clean);
  });
});

describe('нарезка файла', () => {
  let server: Bun.Server<undefined>;
  afterEach(() => server.stop(true));

  /** Проход по одному файлу против заглушки: что ушло и что сказано. */
  async function passOver(content: string) {
    const path = `${home().path}/.claude/projects/-p/s-1.jsonl`;
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, content);
    const texts: string[] = [];
    server = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: async (request) => {
        const packed = new Uint8Array(await request.arrayBuffer());
        const body = new TextDecoder().decode(Bun.gunzipSync(packed));
        const { from, text } = JSON.parse(body) as {
          from: number;
          text: string;
        };
        texts.push(text);
        const next = from + Buffer.byteLength(text);
        return Response.json({ ok: true, value: { kept: next, next } });
      },
    });
    const said: string[] = [];
    const url = `http://127.0.0.1:${server.port}`;
    const passed = await new PolisClient({
      config: { url, key: 'k', repos: [] },
      home: home().path,
      now: () => 0,
      log: (line) => said.push(line),
    }).pass();
    return { passed, texts, said };
  }

  it('буква из двух байт на границе 8 МиБ цела', async () => {
    // Первый байт «я» — последний в пределе.
    const content = `${'a'.repeat(LIMIT - 2)}\nя\n`;

    const { texts } = await passOver(content);

    expect(texts).toHaveLength(2);
    expect(texts.join('')).toBe(content);
  });

  it('строка ровно в предел уходит, недописанная за ней ждёт', async () => {
    const line = `${'a'.repeat(LIMIT - 1)}\n`;

    const { texts, said } = await passOver(`${line}хвост`);

    expect(texts).toEqual([line]);
    expect(said).toEqual(['отдано: файлов 1, частей 1']);
  });

  it('строка на байт длиннее предела — в журнал, файл не идёт', async () => {
    const { passed, texts, said } = await passOver(`${'a'.repeat(LIMIT)}\n`);

    expect(passed).toBe(true);
    expect(texts).toEqual([]);
    expect(said).toEqual(['s-1.jsonl: строка длиннее предела']);
  });
});
