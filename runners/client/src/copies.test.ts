import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { mkdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { useTempDir } from 'dmg-core/testing';
import { PolisClient, run } from './main';

// Чей каталог: записанный в настройке, копия ветки, общий или ничей. Git настоящий,
// вместо polis — заглушка.

const home = useTempDir('client-copies-');
const at = (name: string) => `${realpathSync(home().path)}/${name}`;
const config = () => at('.config/polis-client/config.json');

let sent: { projects: { dir: string; project: string }[] }[];
let server: Bun.Server<undefined>;
beforeEach(() => {
  sent = [];
  const open = ['ann/дом', 'ann/сад'].map((address) => ({ address }));
  server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      if (request.method === 'GET') {
        return Response.json({ ok: true, value: open });
      }
      const packed = new Uint8Array(await request.arrayBuffer());
      const part = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(packed)));
      sent.push(part);
      const next = part.from + Buffer.byteLength(part.text);
      return Response.json({ ok: true, value: { kept: next, next } });
    },
  });
});
afterEach(() => server.stop(true));

function git(dir: string, ...args: string[]): void {
  const who = ['-c', 'user.name=ann', '-c', 'user.email=ann@h.test'];
  const done = Bun.spawnSync(['git', '-C', dir, ...who, ...args]);
  if (!done.success) throw new Error(done.stderr.toString());
}
/** Репозиторий и его копии веток. */
function repo(name: string, ...copies: string[]): void {
  mkdirSync(at(name), { recursive: true });
  git(at(name), 'init', '-q');
  git(at(name), 'commit', '-q', '--allow-empty', '-m', 'раз');
  for (const copy of copies) {
    git(at(name), 'worktree', 'add', '-q', '--detach', at(copy));
  }
}

type Projects = Record<string, string>;
const placed = (projects: Projects): Projects =>
  Object.fromEntries(
    Object.entries(projects).map(([name, project]) => [at(name), project]),
  );

/** Проход с новым файлом сессии; `own` — где домашний каталог. */
async function pass(projects: Projects, own: string) {
  sent = [];
  // Каждому проходу — свой файл: отданный раньше он пропустит.
  await Bun.write(
    at(`${own}/.claude/projects/-p/${crypto.randomUUID()}.jsonl`),
    'раз\n',
  );
  const said: string[] = [];
  const isDone = await new PolisClient({
    config: { url: server.url.origin, key: 'k', projects: placed(projects) },
    home: join(home().path, own),
    now: () => 0,
    log: (line) => said.push(line),
  }).pass();
  return { isDone, said };
}
const taken = () =>
  Object.fromEntries(
    sent[0]?.projects.map(({ dir, project }) => [dir, project]) ?? [],
  );
/** Какие каталоги проход отдал приёму. */
async function given(projects: Projects, own = '.') {
  const { said } = await pass(projects, own);
  expect(said).toEqual(['отдано: файлов 1, частей 1']);
  return taken();
}

/** Команда из каталога: код и всё напечатанное. */
async function polis(cwd: string, projects: Projects, ...args: string[]) {
  const url = server.url.origin;
  const said = { url, key: 'k', projects: placed(projects) };
  await Bun.write(config(), JSON.stringify(said));
  const out: string[] = [];
  const code = await run(args, {
    ...{ home: realpathSync(home().path), cwd: at(cwd), now: () => 0 },
    log: (line) => out.push(line),
    fail: (line) => out.push(line),
    stdin: async () => '',
  });
  return { code, out };
}

describe('копия ветки', () => {
  it('вне записанных каталогов — у проекта своего репозитория', async () => {
    repo('dom', 'trees/dom/a', 'trees/dom/b');

    const all = { dom: 'ann/дом', 'trees/dom/a': 'ann/дом' };
    expect(await given({ dom: 'ann/дом' })).toEqual(
      placed({ ...all, 'trees/dom/b': 'ann/дом' }),
    );
    const cwd = 'trees/dom/b/src';
    const work = await polis(cwd, { dom: 'ann/дом' }, 'work', 'Готово');
    expect(work.out.at(-1)).toBe('записано: ann/дом');
    const list = await polis(cwd, { dom: 'ann/дом' }, 'projects');
    expect(list.out).toEqual(['ann/дом (этот каталог)', 'ann/сад']);
  });

  it('записана сама копия, а не главная — остальные того же проекта', async () => {
    repo('dom', 'a', 'b');

    expect(await given({ a: 'ann/дом' })).toEqual(
      placed({ a: 'ann/дом', b: 'ann/дом', dom: 'ann/дом' }),
    );
  });

  it('записанное сильнее: сама копия и каталог, в котором она лежит', async () => {
    repo('dom', 'a', 'sad/b');
    const projects = { sad: 'ann/сад', a: 'ann/сад', dom: 'ann/дом' };

    expect(await given(projects)).toEqual(placed(projects));
  });

  it('записаны разные проекты — по главной; она не записана — ничья', async () => {
    repo('dom', 'a', 'b', 'c');
    const copies = { a: 'ann/сад', b: 'ann/дом' };

    expect(await given(copies)).toEqual(placed(copies));
    const all = { ...copies, dom: 'ann/дом' };
    expect(await given(all)).toEqual(placed({ ...all, c: 'ann/дом' }));
  });

  it('записана часть репозитория — остальное чужое', async () => {
    repo('.', 'a');
    mkdirSync(at('server'));
    mkdirSync(at('dom'));

    expect(await given({ dom: 'ann/дом' })).toEqual(placed({ dom: 'ann/дом' }));
    const { code } = await polis('server', { dom: 'ann/дом' }, 'work', 'Да');
    expect(code).toBe(1);
  });

  it('домашний каталог и всё, что его содержит, копией не станет', async () => {
    const recorded = { 'trees/dot': 'ann/дом' };
    repo('.', 'trees/dot', 'trees/b');
    mkdirSync(at('users/ann'), { recursive: true });

    const all = placed({ ...recorded, 'trees/b': 'ann/дом' });
    expect(await given(recorded)).toEqual(all);
    expect(await given(recorded, 'users/ann')).toEqual(all);
    const { out } = await polis('server', recorded, 'projects');
    expect(out.at(-1)).toStartWith('этот каталог ничей');
  });

  it('часть репозитория записана за другим проектом — новая копия ничья', async () => {
    repo('mono', 'tree');
    mkdirSync(at('mono/pkg'));
    const other = { mono: 'ann/дом', 'mono/pkg': 'ann/сад' };

    expect(await given(other)).toEqual(placed(other));
    const { out } = await polis('tree/pkg', other, 'projects');
    expect(out.at(-1)).toStartWith('этот каталог ничей');
    const same = { mono: 'ann/дом', 'mono/pkg': 'ann/дом' };
    expect(await given(same)).toEqual(placed({ ...same, tree: 'ann/дом' }));
  });

  it('внутри лежит чужая копия или свой репозиторий — это не часть', async () => {
    repo('mono', 'mono/.trees/a', 'tree');
    repo('mono/lib');
    const inner = { 'mono/.trees/a': 'ann/сад', 'mono/lib': 'ann/сад' };
    const projects = { mono: 'ann/дом', ...inner };

    expect(await given(projects)).toEqual(
      placed({ ...projects, tree: 'ann/дом' }),
    );
  });

  it('записанного каталога уже нет — новой копии он не мешает', async () => {
    repo('dom', 'tree');
    const projects = { dom: 'ann/дом', 'dom/.trees/old': 'ann/сад' };

    const all = placed({ ...projects, tree: 'ann/дом' });
    const { said } = await pass(projects, '.');
    expect(said[0]).toStartWith(`нет каталога ${at('dom/.trees/old')}`);
    expect(taken()).toEqual(all);
  });

  it('git не ответил — ничего не отдаём, и команда говорит об этом', async () => {
    repo('dom', 'a');
    const { spawn } = Bun;
    const spy = spyOn(Bun, 'spawn').mockImplementation(((
      _: string[],
      options: object,
    ) => spawn(['sleep', '9'], options)) as unknown as typeof spawn);

    const [{ isDone, said }, list] = await Promise.all([
      pass({ dom: 'ann/дом' }, '.'),
      polis('a', { dom: 'ann/дом' }, 'projects'),
    ]);
    spy.mockRestore();

    expect(isDone).toBe(false);
    expect(said).toEqual(['git не ответил — проход прерван']);
    expect(sent).toEqual([]);
    expect(list).toEqual({ code: 1, out: ['git не ответил: повтори команду'] });
    // Следующий проход отдаёт и тот файл, уже с копией.
    await pass({ dom: 'ann/дом' }, '.');
    expect(sent.map(({ projects }) => projects.length)).toEqual([2, 2]);
  });

  it('git нет — по настройке', async () => {
    repo('dom', 'a');
    const spy = spyOn(Bun, 'spawn').mockImplementation(() => {
      throw new Error('ENOENT');
    });

    const projects = await given({ dom: 'ann/дом' });
    spy.mockRestore();

    expect(projects).toEqual(placed({ dom: 'ann/дом' }));
  });
});

describe('polis projects говорит, что поправить', () => {
  it('каталог ничей', async () => {
    const { code, out } = await polis('server', { dom: 'ann/дом' }, 'projects');

    expect(code).toBe(0);
    expect(out).toEqual([
      ...['ann/дом', 'ann/сад'],
      `этот каталог ничей, его работа в polis не попадёт: запиши его за проектом в ${config()}`,
    ]);
  });

  it('имени нет среди открытых: каждое раз, со всеми каталогами', async () => {
    const projects = { a: 'ann/баня', b: 'ann/баня', dom: 'ann/дом' };

    const { code, out } = await polis('a', projects, 'projects');

    expect(code).toBe(0);
    expect(out).toEqual([
      ...['ann/дом', 'ann/сад'],
      `нет открытого проекта «ann/баня», за ним записаны ${at('a')}, ${at('b')}: поправь имя в ${config()}`,
    ]);
  });
});

describe('общий каталог', () => {
  /** Проход с файлом сессии, запущенной в `cwd`; `shared` — общие каталоги. */
  async function from(cwd: string, projects: Projects, shared = ['agora']) {
    sent = [];
    for (const dir of ['dom', 'agora']) mkdirSync(at(dir), { recursive: true });
    // У Claude Code каталог назван не с первой строки.
    const rows = [{ type: 'mode' }, { cwd: at(cwd) }, { cwd: at('agora') }];
    await Bun.write(
      at(`.claude/projects/-p/${crypto.randomUUID()}.jsonl`),
      rows.map((row) => `${JSON.stringify(row)}\n`).join(''),
    );
    const said = {
      ...{ url: server.url.origin, key: 'k' },
      ...{ projects: placed(projects), shared: shared.map(at) },
    };
    await Bun.write(config(), JSON.stringify(said));
    const out: string[] = [];
    const code = await run([], {
      ...{ home: realpathSync(home().path), cwd: at('.'), now: () => 0 },
      log: (line) => out.push(line),
      fail: (line) => out.push(line),
      stdin: async () => '',
    });
    expect({ code, out }).toEqual({
      code: 0,
      out: ['отдано: файлов 1, частей 1'],
    });
    return taken();
  }

  it('у сессии проекта — её проекта, и из копии ветки', async () => {
    repo('dom', 'trees/dom/a');
    const all = { dom: 'ann/дом', 'trees/dom/a': 'ann/дом' };
    for (const cwd of ['dom/src', 'trees/dom/a']) {
      expect(await from(cwd, { dom: 'ann/дом' })).toEqual(
        placed({ ...all, agora: 'ann/дом' }),
      );
    }
  });

  it('у сессии вне проектов и из него самого — ничей', async () => {
    for (const cwd of ['чужой', 'agora']) {
      expect(await from(cwd, { dom: 'ann/дом' })).toEqual(
        placed({ dom: 'ann/дом' }),
      );
    }
  });

  it('записанный за проектом остаётся за ним', async () => {
    const both = { dom: 'ann/дом', agora: 'ann/сад' };
    expect(await from('dom', both)).toEqual(placed(both));
  });

  it('нет такого каталога — сказано', async () => {
    mkdirSync(at('dom'));
    const said: string[] = [];
    await new PolisClient({
      config: {
        ...{ url: server.url.origin, key: 'k' },
        ...{ projects: placed({ dom: 'ann/дом' }), shared: [at('agra')] },
      },
      home: join(home().path, '.'),
      now: () => 0,
      log: (line) => said.push(line),
    }).pass();
    expect(said).toEqual([`нет каталога ${at('agra')}: поправь настройку`]);
  });

  it('не полный путь — настройка негодна', async () => {
    const said = { url: 'https://h.test', key: 'k', projects: {} };
    for (const shared of [['agora'], '/agora', [1]]) {
      await Bun.write(config(), JSON.stringify({ ...said, shared }));
      const out: string[] = [];
      const machine = {
        ...{ home: realpathSync(home().path), cwd: at('.'), now: () => 0 },
        log: (line: string) => out.push(line),
        fail: (line: string) => out.push(line),
        stdin: async () => '',
      };
      expect(await run([], machine)).toBe(3);
      expect(out).toEqual(['настройка: shared — нужны полные пути каталогов']);
    }
  });
});
