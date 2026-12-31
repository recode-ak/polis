import { Database } from 'bun:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { App } from '@polis/assembly';
import { UserModuleDef } from '@polis/domain/user/contract';
import { GuestCaller, type Identified, Trace, UserCaller } from 'dmg-core';
import {
  ApiApp,
  CommandEndpoint,
  FeedEndpoint,
  HttpCommandTransport,
  MemoryFeed,
} from 'dmg-core/app';
import {
  expectOk,
  MemoryLogger,
  testAppContext,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person, users } from 'open-users/connect';

// Сервис настоящим процессом: запуск, сигналы, команда рядом на тех же
// данных. Под нагрузкой 5 с по умолчанию мало.

const MAIN = join(import.meta.dir, 'main.ts');
const CLI = join(import.meta.dir, '../../cli/src/main.ts');
const LIMIT = 60_000;

const ANNA = testUuid('anna');
const people = [person({ uuid: ANNA, name: 'Анна', telegramId: 1 })];

const dir = useTempDir('service-');
const running: Bun.Subprocess[] = [];
beforeEach(() =>
  Bun.write(dir().file('users.json'), JSON.stringify(people)).then(() => {}),
);
afterEach(async () => {
  for (const proc of running.splice(0)) {
    proc.kill('SIGKILL');
    await proc.exited;
  }
});

type Vars = Record<string, string>;

function spawn(args: string[], vars: Vars = {}) {
  const {
    APP_MODE: _,
    USERS_URL: __,
    MODEL_URL: ___,
    MODEL_NAME: ____,
    MODEL_KEY: _____,
    INTAKE_PORT: ______,
    INTAKE_KEYS: _______,
    FEED_URL: ________,
    ...env
  } = process.env;
  const data = { APP_DATA_DIR: dir().path, APP_MODE: 'development' };
  const proc = Bun.spawn(['bun', ...args], {
    env: { ...env, ...data, APP_PORT: '0', ...vars },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  running.push(proc);
  return proc;
}

/** Запущенный сервис: ждём строку с адресом. */
async function start(vars: Vars = {}) {
  const proc = spawn([MAIN], vars);
  const { value } = await proc.stdout.getReader().read();
  const line = new TextDecoder().decode(value);
  return { proc, line, url: /http:\S+\d/.exec(line)?.[0] ?? '' };
}

/** Адрес приёма — второй строкой запуска. */
async function intakeUrl(proc: Bun.Subprocess<'ignore', 'pipe', 'pipe'>) {
  let out = '';
  for await (const text of proc.stdout.pipeThrough(new TextDecoderStream())) {
    out += text;
    const said =
      /^приём сессий: (http:\S+\d), ключей — 1, ведут дела — 0$/m.exec(out);
    if (said?.[1]) return said[1];
  }
  throw new Error(`приём не поднялся: ${out}`);
}

/** Сервис, который не поднялся. */
async function refused(vars: Vars) {
  const proc = spawn([MAIN], vars);
  const stderr = await new Response(proc.stderr).text();
  return { code: await proc.exited, reason: stderr.trim() };
}

/** Сервис людей, который отвечает, когда велит тест. */
function slowPeople() {
  const asked = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<void>();
  const api = new ApiApp(testAppContext().app, [users({ people })]);
  const entry = new CommandEndpoint(api, [UserModuleDef], new MemoryLogger());
  const service = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      asked.resolve();
      await answer.promise;
      return entry.handle(request);
    },
  });
  return { service, asked, answer };
}

const traceOf = (name: string) =>
  Trace.fromRequest({ requestId: crypto.randomUUID(), channel: { name } });

/** Действие в этом процессе — подготовить данные. */
async function seed(module: string, uc: string, input: object, by = 'cli') {
  const app = new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { logger: new MemoryLogger() },
  );
  const anna = new UserCaller<Identified>({ uuid: ANNA });
  const command = { uc, input };
  return expectOk(
    await app.dispatchByName(module, command, anna, traceOf(by)),
  ) as Record<string, string>;
}

/** Вопрос гостя сервису — тем же транспортом, что у подключения. */
const ask = (url: string, uc: string, input: object) =>
  new HttpCommandTransport({
    url,
    app: 'shop',
    logger: new MemoryLogger(),
    timeoutMs: 30_000,
  }).send('polis', { uc, input }, new GuestCaller(), testTrace());
const names = async (url: string) => {
  const res = await ask(url, 'listPolises', {});
  if (!res.ok) throw new Error(res.error.code);
  return (res.value as { name: string }[]).map(({ name }) => name).sort();
};

describe('запуск и остановка', () => {
  it.each(['SIGTERM', 'SIGINT'] as const)(
    'адрес и число компаний; %s — код 0',
    async (signal) => {
      await seed('polis', 'registerPolis', {
        name: 'u7-dev',
        leaderId: ANNA,
        basis: 'так решили',
      });
      const { proc, line, url } = await start();

      // Строка о задании может прийти тем же куском.
      expect(line.split('\n')[0]).toBe(`open-polis: ${url}, компаний — 1`);
      expect(await names(url)).toEqual(['u7-dev']);
      // Записей нет, а базы уже есть: в снимок они войдут сегодня же.
      expect(existsSync(dir().file('questionnaires.db'))).toBe(true);
      expect(existsSync(dir().file('activities.db'))).toBe(true);
      proc.kill(signal);
      expect(await proc.exited).toBe(0);
    },
    LIMIT,
  );

  it(
    'модель не названа — строка об этом в stderr; названа — задания в расписании, остановка с кодом 0',
    async () => {
      const off = await start();
      off.proc.kill('SIGTERM');
      const said = await new Response(off.proc.stderr).text();
      expect(said).toContain('Разбор сессий и итог дня выключены');
      expect(said).toContain('MODEL_URL, MODEL_NAME, MODEL_KEY');

      const proc = spawn([MAIN], {
        MODEL_URL: 'http://127.0.0.1:9/v1',
        MODEL_NAME: 'm-1',
        MODEL_KEY: 'key-that-nobody-prints',
      });
      let out = '';
      const lines = proc.stdout.pipeThrough(new TextDecoderStream());
      for await (const text of lines) {
        out += text;
        if (out.includes("'recordWork'")) break;
      }
      proc.kill('SIGTERM');
      expect(await proc.exited).toBe(0);
      out += await new Response(proc.stderr).text();
      expect(out).toStartWith('open-polis: ');
      expect(out).toContain("'parseQuietSessions'");
      expect(out).not.toMatch(/выключен|nobody/);
    },
    LIMIT,
  );

  it(
    'начатый запрос доработан: ответ пришёл, потом выход; копия людей — своя',
    async () => {
      const { polisId } = await seed('polis', 'registerPolis', {
        name: 'u7',
        leaderId: ANNA,
        basis: 'так решили',
      });
      const { service, asked, answer } = slowPeople();
      try {
        const vars = {
          APP_MODE: 'production',
          USERS_URL: `http://127.0.0.1:${service.port}`,
        };
        const { proc, url } = await start(vars);
        const res = ask(url, 'getPolis', { polisId });
        await asked.promise;
        proc.kill('SIGTERM');
        await Bun.sleep(100);
        expect(proc.exitCode).toBeNull();
        answer.resolve();

        expect(await res).toMatchObject({ ok: true, value: { polisId } });
        expect(await proc.exited).toBe(0);

        // Команда с тем же сервисом людей: копия у неё своя.
        const read = [CLI, 'call', 'polis.listPolises'];
        await spawn(read, vars).exited;
        const copies = new Bun.Glob('users-copy*').scan(dir().path);
        expect((await Array.fromAsync(copies)).sort()).toEqual([
          'users-copy-cli.json',
          'users-copy-service.json',
        ]);
      } finally {
        await service.stop(true);
      }
    },
    LIMIT,
  );

  it(
    'негодная настройка или данные — код 3 и причина одной строкой',
    async () => {
      const taken = Bun.serve({
        hostname: '127.0.0.1',
        port: 0,
        fetch: () => new Response(),
      });
      const missing = dir().file('dtaa');
      const broken = dir().file('broken');
      await Bun.write(join(broken, 'polis.polis.json'), '[{');
      try {
        const cases: [Vars, string][] = [
          [{ APP_PORT: '' }, 'APP_PORT: ожидается номер порта'],
          [{ APP_MODE: '' }, 'USERS_URL: в production нужен адрес'],
          [{ APP_DATA_DIR: missing }, `Каталога данных нет: ${missing}`],
          [{ APP_DATA_DIR: broken }, `Файл компаний не читается: ${broken}`],
          [{ APP_PORT: `${taken.port}` }, 'Failed to start server'],
        ];
        const results = await Promise.all(cases.map(([vars]) => refused(vars)));

        for (const [i, { code, reason }] of results.entries()) {
          expect(reason).toStartWith(cases[i]?.[1] ?? '—');
          expect(reason).not.toContain('\n');
          expect(code).toBe(3);
        }
      } finally {
        await taken.stop(true);
      }
    },
    LIMIT,
  );
});

describe('приём из сети', () => {
  const key = 'k'.repeat(43);
  const on = { INTAKE_PORT: '0', INTAKE_KEYS: `${key}:${ANNA}` };

  it(
    'порта нет — строка об этом, сервис работает; есть — адрес и число ключей, без самих ключей',
    async () => {
      const off = await start();
      expect(await names(off.url)).toEqual([]);
      off.proc.kill('SIGTERM');
      const said = await new Response(off.proc.stderr).text();
      expect(said).toContain(
        'Приём сессий по сети не включён: не задан INTAKE_PORT',
      );
      expect(await off.proc.exited).toBe(0);

      const proc = spawn([MAIN], on);
      const url = await intakeUrl(proc);
      expect((await fetch(url)).status).toBe(404);
      proc.kill('SIGTERM');
      expect(await proc.exited).toBe(0);
      const err = await new Response(proc.stderr).text();
      expect(err).not.toMatch(/не включён|kkk/);
    },
    LIMIT,
  );

  it(
    'начатая подача доработана: ответ пришёл, потом выход',
    async () => {
      const { service, asked, answer } = slowPeople();
      try {
        const USERS_URL = `http://127.0.0.1:${service.port}`;
        const proc = spawn([MAIN], { ...on, USERS_URL });
        const url = await intakeUrl(proc);
        const row = { file: 's-1.jsonl', from: 0, text: '{}\n', projects: [] };
        const part = { agent: 'claude-code', session: 's-1', ...row };
        const res = fetch(`${url}/session-parts`, {
          method: 'POST',
          headers: { authorization: `Bearer ${key}` },
          body: Bun.gzipSync(Buffer.from(JSON.stringify(part))),
        });
        await asked.promise;
        proc.kill('SIGTERM');
        await Bun.sleep(100);
        expect(proc.exitCode).toBeNull();
        answer.resolve();

        const taken = { ok: true, value: { kept: 0, next: 3 } };
        expect(await (await res).json()).toMatchObject(taken);
        expect(await proc.exited).toBe(0);
      } finally {
        await service.stop(true);
      }
    },
    LIMIT,
  );

  it(
    'порт занят или ключи негодны — код 3 и причина без ключа, процесс не висит',
    async () => {
      const taken = Bun.serve({
        hostname: '127.0.0.1',
        port: 0,
        fetch: () => new Response(),
      });
      try {
        const cases: [Vars, string][] = [
          [{ ...on, INTAKE_PORT: `${taken.port}` }, 'Failed to start server'],
          [{ ...on, INTAKE_KEYS: `${key}:anna` }, 'INTAKE_KEYS: запись 1'],
        ];
        for (const [vars, expected] of cases) {
          const { code, reason } = await refused(vars);
          expect(reason).toStartWith(expected);
          expect(reason).not.toMatch(/\n|kkk/);
          expect(code).toBe(3);
        }
      } finally {
        await taken.stop(true);
      }
    },
    LIMIT,
  );
});

describe('вести соседям', () => {
  const OFF = 'События приложениям не уходят: не задан FEED_URL';
  const SCHOOL = 'open-school';
  /** Команда, у которой есть весть: поручение себе закрыто. */
  const command = async (vars: Vars, taskId: string) => {
    const args = ['--user', ANNA, '--input', JSON.stringify({ taskId })];
    const proc = spawn([CLI, 'call', 'projects.completeTask', ...args], vars);
    const said = await new Response(proc.stderr).text();
    return { code: await proc.exited, said: said.trim() };
  };
  const errand = async () => {
    const { polisId } = await seed('polis', 'registerPolis', {
      ...{ name: 'Школа', leaderId: ANNA, basis: 'так решили' },
      ownerApp: SCHOOL,
    });
    const [first = '', second = ''] = ['one', 'two'].map(testUuid);
    for (const taskId of [first, second]) {
      const about = { taskId, polisId, text: 'Позвонить', assigneeId: ANNA };
      // Действует хозяин полиса, а не команда: имя — из подписи.
      await seed('projects', 'createTask', about, SCHOOL);
    }
    return [first, second] as const;
  };

  it(
    'адреса нет — говорят об этом и сервис, и команда; негодный — код 3',
    async () => {
      const [taskId] = await errand();
      const { proc } = await start();
      proc.kill('SIGTERM');
      expect(await new Response(proc.stderr).text()).toContain(OFF);
      expect(await proc.exited).toBe(0);
      expect(await command({}, taskId)).toEqual({ code: 0, said: OFF });

      const { code, reason } = await refused({ FEED_URL: 'шина' });
      expect(code).toBe(3);
      expect(reason).toStartWith('FEED_URL: ожидается адрес');
    },
    LIMIT,
  );

  it(
    'весть команды относит сервис; остановка прощается с шиной, код 0',
    async () => {
      const [taskId] = await errand();
      const feed = new MemoryFeed({ clock: Date.now });
      const { handle } = new FeedEndpoint({ feed, logger: new MemoryLogger() });
      const bus = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: handle });
      const heard = async () => {
        const page = await feed.from('polis').read(SCHOOL, null);
        return page.kind === 'page' ? page.events : [];
      };
      try {
        const vars = { FEED_URL: `http://127.0.0.1:${bus.port}` };
        const { proc } = await start(vars);
        expect(await command(vars, taskId)).toEqual({ code: 0, said: '' });
        while ((await heard().catch(() => [])).length === 0) {
          await Bun.sleep(50);
        }
        expect(await heard()).toMatchObject([
          { envelope: { name: 'projects.task.settled', payload: { taskId } } },
        ]);
        proc.kill('SIGTERM');
        expect(await proc.exited).toBe(0);
        expect(await new Response(proc.stderr).text()).not.toContain(OFF);
        // Простился — читателю сразу видно, что издателя нет.
        await expect(heard()).rejects.toThrow();
      } finally {
        await bus.stop(true);
      }
    },
    LIMIT,
  );
});

describe('команда рядом с сервисом', () => {
  const call = (address: string, input: object) => {
    const args = [CLI, 'call', address, '--user', ANNA, '--input'];
    return spawn([...args, JSON.stringify(input)]);
  };
  const outcome = async (proc: ReturnType<typeof call>) => {
    const res = JSON.parse(await new Response(proc.stdout).text());
    return { code: await proc.exited, error: res.error?.code };
  };

  it(
    'команды разом: каждая видит запись прежней, сервис отвечает новое',
    async () => {
      const { polisId } = await seed('polis', 'registerPolis', {
        ...{ name: 'u7-dev', leaderId: ANNA, basis: 'так решили' },
      });
      const project = { polisId, result: 'Работает', managerId: ANNA };
      const made = [];
      for (const name of ['Портал', 'Сайт']) {
        const input = { ...project, name };
        made.push(await seed('projects', 'createProject', input));
      }
      const { url } = await start();
      const files = () =>
        Promise.all(
          ['polis.polis.json', 'projects.project.json'].map((name) =>
            Bun.file(dir().file(name)).text(),
          ),
        );
      const before = await files();

      // Замок держит сам тест — иначе гонка была бы случаем.
      const lock = new Database(dir().file('.lock'), { create: true });
      lock.run('BEGIN EXCLUSIVE');
      const same = (address: string, inputs: object[]) =>
        inputs.map((input) => call(address, input));
      const bakery = { name: 'Пекарня', leaderId: ANNA, basis: 'так решили' };
      const register = same('polis.registerPolis', [bakery, bakery]);
      const till = { ...project, name: 'Касса' };
      const create = same('projects.createProject', [till, till]);
      // Разные проекты хотят одно имя: правило смотрит на соседа.
      const wanted = { name: 'Витрина', reason: 'Уточнили' };
      const change = same(
        'projects.changeProject',
        made.map(({ projectId }) => ({ projectId, ...wanted })),
      );
      const rename = call('polis.renamePolis', { polisId, name: 'u7' });
      const actions = [...register, ...create, ...change, rename];

      // Чтения не ждут. Команда запущена последней: ответила она — успели бы и
      // действия, не держи их замок.
      const read = call('polis.listPolises', {});
      expect(await outcome(read)).toEqual({ code: 0, error: undefined });
      expect(await names(url)).toEqual(['u7-dev']);
      expect(actions.map(({ exitCode }) => exitCode)).toEqual(
        actions.map(() => null),
      );
      expect(await files()).toEqual(before);
      lock.close();

      const pairs = [
        [register, 'POLIS_NAME_TAKEN'],
        [create, 'PROJECT_NAME_TAKEN'],
        [change, 'PROJECT_NAME_TAKEN'],
      ] as const;
      for (const [pair, error] of pairs) {
        const both = await Promise.all(pair.map(outcome));
        expect(both.sort((a, b) => a.code - b.code)).toEqual([
          { code: 0, error: undefined },
          { code: 2, error },
        ]);
      }
      expect((await outcome(rename)).code).toBe(0);
      expect(await names(url)).toEqual(['u7', 'Пекарня']);
    },
    LIMIT,
  );
});
