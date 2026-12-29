import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { existsSync } from 'node:fs';
import { useTempDir } from 'dmg-core/testing';
import { run } from './main';

// `polis trap` против заглушки. С настоящим приёмом —
// runners/service/src/client-traps.test.ts.

const KEY = 'key-7f';
const NO = 'K-20261130-ab12';
const BUN = {
  no: NO,
  title: 'ssh: bun не найден',
  fix: 'export PATH=~/.bun/bin:$PATH\nв начале команды',
};
const home = useTempDir('client-traps-');

type Asked = { path: string; key: string | null; input: object };
let asked: Asked[];
let answer: (asked: Asked) => Response | Promise<Response>;
let server: Bun.Server<undefined>;

const ok = (value: unknown) => () => Response.json({ ok: true, value });
const refusal = (status: number, code: string, payload?: object) => () =>
  Response.json({ ok: false, error: { code, payload } }, { status });

beforeEach(async () => {
  asked = [];
  answer = ok([]);
  server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      const packed = new Uint8Array(await request.arrayBuffer());
      const one = {
        path: `${request.method} ${new URL(request.url).pathname}`,
        key: request.headers.get('authorization'),
        input: JSON.parse(new TextDecoder().decode(Bun.gunzipSync(packed))),
      };
      asked.push(one);
      return answer(one);
    },
  });
  await Bun.write(
    home().file('.config/polis-client/config.json'),
    JSON.stringify({
      ...{ url: `http://127.0.0.1:${server.port}`, key: KEY },
      projects: { '/w': 'ann/дом' },
    }),
  );
});
afterEach(() => server.stop(true));

/** Команда: код, вывод и отказ. */
async function polis(args: string[], stdin = '') {
  const [out, err]: [string[], string[]] = [[], []];
  const code = await run(args, {
    ...{ home: home().path, cwd: '/w', now: () => 0 },
    log: (line) => out.push(line),
    fail: (line) => err.push(line),
    stdin: async () => stdin,
  });
  expect(out.concat(err).join()).not.toContain(KEY);
  return { code, out: out.join('\n'), err: err.join('\n') };
}
const trap = (...args: string[]) => polis(['trap', ...args]);

/** Ждать не дольше: срок сверяем, а не ждём. */
async function timeouts(act: () => Promise<unknown>) {
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const spy = spyOn(AbortSignal, 'timeout').mockImplementation(() =>
    timeout(50),
  );
  answer = () => new Promise(() => {});
  await act();
  const calls = spy.mock.calls.flat();
  spy.mockRestore();
  return calls;
}

describe('polis trap find и show', () => {
  it('нашлось — номер, заголовок и решение; текст ушёл как есть, под ключом', async () => {
    answer = ok([BUN]);
    const text = '-bash: line 1: bun: command not found --symptom';
    expect(await trap('find', text)).toEqual({
      code: 0,
      out: `${NO}  ssh: bun не найден
  export PATH=~/.bun/bin:$PATH
  в начале команды
Целиком: polis trap show <номер>`,
      err: '',
    });
    expect(asked).toEqual([
      { path: 'POST /traps/find', key: `Bearer ${KEY}`, input: { text } },
    ]);
  });

  it('ничего похожего — код 0', async () => {
    const said = { code: 0, out: 'ничего похожего', err: '' };
    expect(await trap('find', 'раз', 'два')).toEqual(said);
    expect(asked[0]?.input).toEqual({ text: 'раз два' });
  });

  it('длинное решение в списке обрывается', async () => {
    answer = ok([{ ...BUN, fix: 'я'.repeat(601) }]);
    const { out } = await trap('find', 'x');
    expect(out).toContain(`  ${'я'.repeat(600)}…\n`);
  });

  it('целиком: кто и когда, устарела ли', async () => {
    const at = Date.UTC(2026, 10, 30);
    const recorded = { by: { name: 'Анна' }, at };
    const full = {
      ...{ ...BUN, symptoms: ['раз', 'два'], cause: 'PATH', recorded },
      opened: 3,
    };
    answer = ok(full);
    expect((await trap('show', NO)).out).toBe(`${NO}  ssh: bun не найден
Симптомы:
  раз
  два
Причина:
  PATH
Решение:
  export PATH=~/.bun/bin:$PATH
  в начале команды
Записал: Анна, 2026-11-30; открывали: 3`);

    const by = {};
    answer = ok({
      ...full,
      edited: { by, at },
      outdated: { why: 'да', by, at },
    });
    const { out } = await trap('show', NO);
    expect(out).toContain('УСТАРЕЛА (имя неизвестно, 2026-11-30): да');
    expect(out).toContain('; правил: имя неизвестно, 2026-11-30;');
  });
});

describe('polis trap add, edit и stale', () => {
  const ADD = [
    ...['add', 'ssh: bun не найден', '--symptom', '-bash: bun: not found'],
    ...['--cause=PATH=пуст', '--fix', '- export PATH', '--symptom', 'help'],
  ];

  it('записано: значения с «-» и «=» целы; что вырезано — видно', async () => {
    answer = ok({ no: NO, cut: [{ what: 'password', count: 1 }] });
    const { code, out } = await trap(...ADD);
    expect([code, out]).toEqual([0, `записано: ${NO}; вырезано: пароль — 1`]);
    const input = {
      title: 'ssh: bun не найден',
      symptoms: ['-bash: bun: not found', 'help'],
      cause: 'PATH=пуст',
      fix: '- export PATH',
    };
    expect(asked).toMatchObject([{ path: 'POST /traps/record', input }]);
    expect(asked[0]?.input).toEqual(input);

    await trap(...ADD, '--another');
    expect(asked[1]?.input).toEqual({ ...input, another: true });
  });

  it('похожая есть — она сама и что делать, код 1', async () => {
    answer = refusal(409, 'TRAP_SIMILAR', { similar: [BUN] });
    expect(await trap(...ADD)).toEqual({
      code: 1,
      out: '',
      err: `не записано, похожая уже есть:
${NO}  ssh: bun не найден
  export PATH=~/.bun/bin:$PATH
  в начале команды
Та же — дополни: polis trap edit ${NO} --symptom '…'
Другая — повтори с --another`,
    });
  });

  it('правка — только названное; устарела — почему', async () => {
    answer = ok({ cut: [] });
    const edited = await trap('edit', NO, '--symptom', 'раз', '--fix', 'два');
    expect(edited.out).toBe(`поправлено: ${NO}`);
    const stale = await trap('stale', NO, '--why', 'починили');
    expect(stale.out).toBe(`из поиска убрана: ${NO}`);
    expect(asked.map(({ path, input }) => [path, input])).toEqual([
      ['POST /traps/edit', { no: NO, symptoms: ['раз'], fix: 'два' }],
      ['POST /traps/outdate', { no: NO, why: 'починили' }],
    ]);
  });

  it.each([
    [refusal(404, 'TRAP_NOT_FOUND'), 'нет ловушки с таким номером'],
    [
      refusal(409, 'TRAP_TOO_MANY_SYMPTOMS'),
      'симптомов стало бы больше десяти',
    ],
    [
      refusal(422, 'INPUT_VALIDATION', {
        issues: [{ path: 'fix', message: 'Слишком длинно' }],
      }),
      'fix — Слишком длинно (пределы, знаков: симптом и заголовок — 500, причина и решение — 4000, поиск — 20 000)',
    ],
    [refusal(409, 'DATA_BUSY'), 'polis ответил 409 DATA_BUSY'],
  ])('отказ polis — словами, код 1', async (respond, why) => {
    answer = respond;
    const said = await trap('edit', NO, '--fix', 'x');
    expect(said).toEqual({ code: 1, out: '', err: `${why}: не записано` });
  });
});

describe('polis не ответил или ответил не то', () => {
  it('нет строки в nginx — 404 страницей: не «ничего похожего», а отказ', async () => {
    answer = () => new Response('<html>404</html>', { status: 404 });
    const said = { code: 1, out: '', err: 'polis ответил 404' };
    expect(await trap('find', 'x')).toEqual(said);
    expect(await trap('stale', NO, '--why', 'x')).toMatchObject({
      code: 1,
      err: 'polis ответил 404: не записано, повтори позже',
    });
  });

  it('200, но не polis — тоже отказ', async () => {
    answer = () => Response.json([]);
    expect(await trap('find', 'x')).toMatchObject({
      ...{ code: 1, err: 'polis ответил 200' },
    });
  });

  it('связи нет — сказано, код 1; ждём пять секунд, не дольше', async () => {
    expect(await timeouts(() => trap('find', 'x'))).toEqual([5000]);
    await server.stop(true);
    const err = 'нет связи с polis';
    expect(await trap('find', 'x')).toEqual({ code: 1, out: '', err });
    expect(await trap('stale', NO, '--why', 'x')).toMatchObject({
      ...{ code: 1, err: `${err}: не записано, повтори позже` },
    });
  });
});

describe('слова команды', () => {
  it.each([
    [['find'], 'нужен текст ошибки'],
    [['show'], 'нужен номер'],
    [['edit', NO], 'нужно хотя бы одно'],
    [['stale', NO], 'нужно --why'],
    [['add'], 'нужен заголовок'],
    [['add', 'x', '--cause', 'y', '--fix', 'z'], 'нужен --symptom'],
    [['add', 'x', '--symptom', 'y', '--fix', 'z'], 'нужна --cause'],
    [['add', 'x', '--symptom', 'y', '--cause', 'z'], 'нужен --fix'],
    [['add', 'x', '--fix'], 'у --fix нет значения'],
    [['add', 'x', '--fix', '--cause', 'y'], 'у --fix нет значения'],
    [['add', 'x', '--fix='], 'у --fix нет значения'],
    [['add', 'ssh', 'bun'], 'не разобрал «bun»: слова — в кавычках'],
    [['add', 'x', '--symptoms', 'y'], 'не разобрал «--symptoms»'],
    [['add', 'x', '--title', 'y'], 'не разобрал «--title»'],
    [['edit', NO, '--another'], 'не разобрал «--another»'],
    [['serach', 'x'], 'не разобрал команду'],
  ])('%j — отказ с подсказкой, polis не спрошен', async (args, reason) => {
    const { code, out, err } = await trap(...args);
    expect([code, out, asked]).toEqual([1, '', []]);
    expect(err).toStartWith(reason);
    expect(err).toContain('polis trap find');
  });

  it('помощь — без настройки; общая помощь о ловушках говорит', async () => {
    await Bun.file(home().file('.config/polis-client/config.json')).delete();
    for (const args of [[], ['help'], ['--help'], ['add', '--help']]) {
      const { code, out } = await trap(...args);
      expect([args, code]).toEqual([args, 0]);
      expect(out).toContain('--symptom');
    }
    expect((await polis(['--help'])).out).toContain('polis trap --help');
    expect((await trap('find', 'x')).code).toBe(3);
  });
});

describe('подсказка упавшей команде', () => {
  const ERROR = 'bash: line 1: bun: command not found';
  const failure = (over: object = {}) =>
    JSON.stringify({
      session_id: 's-1',
      tool_name: 'Bash',
      tool_input: { command: 'ssh host bun install' },
      error: `Exit code 127\nначали\n\u001b[31m${ERROR}\u001b[0m\nконец`,
      ...over,
    });
  const hint = (input = failure()) => polis(['trap', 'hint'], input);
  const SILENT = { code: 0, out: '', err: '' };

  it('спрошено строкой ошибки и только наверняка; ответ — решение, агенту', async () => {
    answer = ok([BUN]);
    const { code, out } = await hint();
    expect(code).toBe(0);
    expect(asked).toMatchObject([
      { path: 'POST /traps/find', input: { text: ERROR, sure: true } },
    ]);
    const { hookSpecificOutput: said } = JSON.parse(out);
    expect(said.hookEventName).toBe('PostToolUseFailure');
    expect(said.additionalContext).toContain(NO);
    expect(said.additionalContext).toContain('export PATH');
  });

  it('в той же сессии второй раз молчит, в другой — говорит', async () => {
    answer = ok([BUN]);
    await hint();
    expect(await hint()).toEqual(SILENT);
    const other = await hint(failure({ session_id: '../../s-2' }));
    expect(other.out).toContain(NO);
    const hints = '.local/state/polis-client/hints';
    expect(existsSync(home().file(`${hints}/______s-2`))).toBe(true);
  });

  it.each([
    ['не Bash', failure({ tool_name: 'Edit' })],
    ['сама команда', failure({ tool_input: { command: 'polis trap show x' } })],
    ['строк ошибки нет', failure({ error: 'Exit code 1\nещё вывод команды' })],
    [
      'обёртки, разведка и короткое',
      failure({
        error: [
          'error: script "test" exited with code 1',
          'ls: x: No such file or directory',
          'AssertionError',
          ' 3 fail',
        ].join('\n'),
      }),
    ],
    ['ошибки нет', failure({ error: undefined })],
    ['не JSON', 'не JSON'],
  ])('%s — тишина, в сеть не ходит', async (_, input) => {
    expect(await hint(input)).toEqual(SILENT);
    expect(asked).toEqual([]);
  });

  it('строк — до пяти разных, по 200 знаков', async () => {
    const long = `error: ${'очень длинно '.repeat(30)}`;
    const many = [0, 0, 1, 2, 3, 4, 5].map((at) => `error: вид номер ${at}`);
    await hint(failure({ error: [long, ...many].join('\n') }));
    const [{ text }] = asked.map(({ input }) => input) as [{ text: string }];
    const lines = text.split('\n');
    expect(lines.map((line) => line.length)).toEqual([200, 18, 18, 18, 18]);
  });

  it('пусто, отказ, нет связи или настройки — тишина, код 0', async () => {
    expect(await hint()).toEqual(SILENT);
    answer = () => new Response('<html>', { status: 404 });
    expect(await hint()).toEqual(SILENT);
    expect(await timeouts(hint)).toEqual([1500]);
    await server.stop(true);
    expect(await hint()).toEqual(SILENT);
    await Bun.file(home().file('.config/polis-client/config.json')).delete();
    expect(await hint()).toEqual(SILENT);
  });
});
