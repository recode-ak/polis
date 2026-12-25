import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { App } from '@polis/assembly';
import { MemoryLogger, testUuid } from 'dmg-core/testing';
import { person, type UsersSource } from 'open-users/connect';
import { RunnerCli, USAGE } from './runner-cli';
import type { CliIo } from './runner-cli.types';

// CLI-раннер: argv → резолвер Caller → вывод; коды выхода. Вывод — в буфер
// io, данные — во временном каталоге.

const USER = '5e3d1c2b-7a6f-4e8d-b9c0-a1f2e3d4c5b6';
const PRINCIPAL = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'runner-cli-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Буфер вывода: строки stdout и stderr. */
class BufferIo implements CliIo {
  readonly stdout: string[] = [];
  readonly stderr: string[] = [];
  out(line: string): void {
    this.stdout.push(line);
  }
  err(line: string): void {
    this.stderr.push(line);
  }
}

const people = [person({ uuid: USER, name: 'Вера', telegramId: 1001 })];

const run = (...argv: string[]) => runWith({ people }, ...argv);

async function runWith(users: UsersSource, ...argv: string[]) {
  const io = new BufferIo();
  const app = new App(
    { mode: 'test', dataDir: dir, users },
    { logger: new MemoryLogger() },
  );
  const code = await new RunnerCli(app).run(argv, io);
  return { code, io };
}

describe('RunnerCli: whoami', () => {
  it('без --user — гость, код 0', async () => {
    const res = await run('whoami');

    expect(res.code).toBe(0);
    expect(res.io.stdout).toEqual(['{"kind":"guest"}']);
  });

  it('--user, которого сервис людей знает, — пользователь, не знает — гость; код 0', async () => {
    const known = await run('whoami', '--user', USER);
    const stranger = await run('whoami', '--user', testUuid('stranger'));

    expect([known.code, stranger.code]).toEqual([0, 0]);
    expect(known.io.stdout).toEqual(['{"kind":"user"}']);
    expect(stranger.io.stdout).toEqual(['{"kind":"guest"}']);
  });

  it('--user, а сервис людей молчит — SERVICE_UNAVAILABLE в stdout, код 2', async () => {
    const closed = Bun.serve({ port: 0, fetch: () => new Response() });
    const url = `http://127.0.0.1:${closed.port}`;
    await closed.stop(true);

    const res = await runWith({ url, app: 'polis' }, 'whoami', '--user', USER);

    expect(res.code).toBe(2);
    expect(res.io.stderr).toEqual([]);
    expect(JSON.parse(res.io.stdout.join(''))).toMatchObject({
      ok: false,
      error: { code: 'SERVICE_UNAVAILABLE', payload: { service: 'user' } },
    });
  });

  it('--user без значения — ошибка ввода, код 1', async () => {
    const res = await run('whoami', '--user');

    expect(res.code).toBe(1);
    expect(res.io.stdout).toEqual([]);
    expect(res.io.stderr).toEqual(['whoami: нет значения у --user', USAGE]);
  });

  it('--user не uuid — ошибка ввода, код 1', async () => {
    const res = await run('whoami', '--user', 'admin');

    expect(res.code).toBe(1);
    expect(res.io.stderr).toEqual(['--user: не uuid — admin', USAGE]);
  });
});

describe('RunnerCli: делегирование', () => {
  it('заявка — DELEGATION_DENIED disabled в stdout, код 2', async () => {
    const res = await run(
      'whoami',
      '--user',
      USER,
      '--on-behalf',
      PRINCIPAL,
      '--delegation',
      'del-1',
    );

    expect(res.code).toBe(2);
    expect(res.io.stderr).toEqual([]);
    expect(JSON.parse(res.io.stdout.join(''))).toMatchObject({
      ok: false,
      error: { code: 'DELEGATION_DENIED', payload: { reason: 'disabled' } },
    });
  });

  it('одна из двух опций — ошибка ввода, код 1', async () => {
    const res = await run('whoami', '--user', USER, '--on-behalf', PRINCIPAL);

    expect(res.code).toBe(1);
    expect(res.io.stdout).toEqual([]);
    expect(res.io.stderr).toEqual([
      '--on-behalf и --delegation задаются вместе',
      USAGE,
    ]);
  });
});

describe('RunnerCli: call', () => {
  it('модуль не подключён — Result OPERATION_NOT_FOUND в stdout, код 2', async () => {
    const res = await run(
      'call',
      'missing.create',
      '--input',
      '{"title":"Хлеб"}',
      '--user',
      USER,
    );

    expect(res.code).toBe(2);
    expect(res.io.stderr).toEqual([]);
    expect(JSON.parse(res.io.stdout.join(''))).toMatchObject({
      ok: false,
      error: {
        code: 'OPERATION_NOT_FOUND',
        payload: { module: 'missing', uc: 'create' },
      },
    });
  });

  it('без адреса — ошибка ввода, код 1', async () => {
    const res = await run('call');

    expect(res.code).toBe(1);
    expect(res.io.stderr).toEqual([
      'call: нужен адрес <module>.<operation>',
      USAGE,
    ]);
  });

  it('адрес без операции — ошибка ввода, код 1', async () => {
    const res = await run('call', 'todo');

    expect(res.code).toBe(1);
    expect(res.io.stderr).toEqual([
      'call: адрес «todo» — ожидается <module>.<operation>',
      USAGE,
    ]);
  });

  it('--input не JSON — ошибка ввода, код 1', async () => {
    const res = await run('call', 'todo.createTask', '--input', '{title}');

    expect(res.code).toBe(1);
    expect(res.io.stdout).toEqual([]);
    expect(res.io.stderr[0]).toStartWith('call: --input — не JSON');
  });

  it('--input-file — вход из файла: ответ тот же, что у --input', async () => {
    const path = join(dir, 'input.json');
    const input = JSON.stringify({
      name: 'u7-dev',
      leaderId: USER,
      basis: 'так решили',
    });
    writeFileSync(path, input);
    const call = ['call', 'polis.registerPolis', '--user', USER];

    const res = await run(...call, '--input-file', path);

    expect(res.code).toBe(0);
    const again = await run(...call, '--input', input);
    expect(again.io.stdout.join('')).toContain('POLIS_NAME_TAKEN');
  });

  it('--input-file: файла нет, не JSON, рядом --input — ошибка ввода без содержимого файла', async () => {
    const path = join(dir, 'input.json');
    writeFileSync(path, 'тайна из файла');
    const call = ['call', 'polis.registerPolis', '--input-file'];
    const absent = join(dir, 'нет.json');

    const cases = [
      [[absent], `call: --input-file — не прочесть: ${absent}`],
      [[path], `call: --input-file — в файле не JSON: ${path}`],
      [
        [path, '--input', '{}'],
        'call: --input и --input-file вместе не задаются',
      ],
    ] as const;
    for (const [args, message] of cases) {
      const res = await run(...call, ...args);
      expect(res.code).toBe(1);
      expect(res.io.stderr).toEqual([message, USAGE]);
    }
  });

  it('неизвестная или повторная опция — ошибка ввода, код 1', async () => {
    const unknown = await run('call', 'todo.createTask', '--title', 'Хлеб');
    const twice = await run('call', 'a.b', '--user', USER, '--user', USER);

    expect(unknown.code).toBe(1);
    expect(unknown.io.stderr).toEqual([
      'call: неизвестная опция --title',
      USAGE,
    ]);
    expect(twice.io.stderr).toEqual(['call: --user указан дважды', USAGE]);
  });
});

describe('RunnerCli', () => {
  it('без команды — справка в stdout, код 0', async () => {
    const res = await run();

    expect(res.code).toBe(0);
    expect(res.io.stdout).toEqual([USAGE]);
    expect(res.io.stderr).toEqual([]);
  });

  it('--help — справка, код 0', async () => {
    expect((await run('--help')).code).toBe(0);
  });

  it('неизвестная команда — stderr, код 1', async () => {
    const res = await run('drop-all');

    expect(res.code).toBe(1);
    expect(res.io.stdout).toEqual([]);
    expect(res.io.stderr).toEqual(['неизвестная команда: drop-all', USAGE]);
  });
});
