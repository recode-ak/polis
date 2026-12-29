import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { useTempDir } from 'dmg-core/testing';
import { PolisClient, run } from './main';

// Клиент против настоящего приёма — runners/service/src/client.test.ts. Здесь
// вместо него заглушка; всё выдумано.

const LIMIT = 8 * 1024 * 1024;
const home = useTempDir('client-unit-');

/** Ответ заглушки. */
let answer: (request: Request) => Response | Promise<Response>;
let server: Bun.Server<undefined>;
beforeEach(() => {
  server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request) => answer(request),
  });
});
afterEach(() => server.stop(true));
const address = () => `http://127.0.0.1:${server.port}`;

type Part = { from: number; text: string; projects: object[] };
const partOf = async (request: Request): Promise<Part> => {
  const packed = new Uint8Array(await request.arrayBuffer());
  return JSON.parse(new TextDecoder().decode(Bun.gunzipSync(packed)));
};

/** Проход против заглушки: что ушло и что сказано. */
async function pass(
  files: Record<string, string>,
  projects: Record<string, string> = {},
  unknown?: string[],
) {
  for (const [name, content] of Object.entries(files)) {
    const path = `${home().path}/.claude/projects/-p/${name}`;
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, content);
  }
  const parts: Part[] = [];
  answer = async (request) => {
    const part = await partOf(request);
    parts.push(part);
    const next = part.from + Buffer.byteLength(part.text);
    return Response.json({ ok: true, value: { kept: next, next, unknown } });
  };
  const said: string[] = [];
  const passed = await new PolisClient({
    config: { url: address(), key: 'k', projects },
    home: home().path,
    now: () => 0,
    log: (line) => said.push(line),
  }).pass();
  return { passed, parts, texts: parts.map(({ text }) => text), said };
}

describe('нарезка файла', () => {
  it('буква из двух байт на границе 8 МиБ цела', async () => {
    // Первый байт «я» — последний в пределе.
    const content = `${'a'.repeat(LIMIT - 2)}\nя\n`;

    const { texts } = await pass({ 's-1.jsonl': content });

    expect(texts).toHaveLength(2);
    expect(texts.join('')).toBe(content);
  });

  it('строка ровно в предел уходит, недописанная за ней ждёт', async () => {
    const line = `${'a'.repeat(LIMIT - 1)}\n`;

    const { texts, said } = await pass({ 's-1.jsonl': `${line}хвост` });

    expect(texts).toEqual([line]);
    expect(said).toEqual(['отдано: файлов 1, частей 1']);
  });

  it('строка на байт длиннее предела — в журнал, файл не идёт', async () => {
    const { passed, texts, said } = await pass({
      's-1.jsonl': `${'a'.repeat(LIMIT)}\n`,
    });

    expect(passed).toBe(true);
    expect(texts).toEqual([]);
    expect(said).toEqual(['s-1.jsonl: строка длиннее предела']);
  });
});

it('ответа на часть ждём минуту, не дольше', async () => {
  const spy = spyOn(AbortSignal, 'timeout');

  await pass({ 's-1.jsonl': 'раз\n' });

  expect(spy.mock.calls).toEqual([[60_000]]);
  spy.mockRestore();
});

describe('каталоги проектов', () => {
  const FILES = { 's-1.jsonl': 'раз\n', 's-2.jsonl': 'два\n' };

  it('уходят с каждой частью: каталог и имя, как в настройке', async () => {
    const dir = home().path;

    const { parts, said } = await pass(FILES, { [dir]: 'Ann/Завод' });

    const projects = [{ dir, project: 'Ann/Завод' }];
    expect(parts.map((part) => part.projects)).toEqual([projects, projects]);
    expect(said).toEqual(['отдано: файлов 2, частей 2']);
  });

  it('имён нет среди открытых — строка на имя, раз за проход', async () => {
    const { said } = await pass(FILES, {}, ['ann/завод', 'ann/сад']);

    expect(said).toEqual([
      'нет проекта «ann/завод»: поправь настройку',
      'нет проекта «ann/сад»: поправь настройку',
      'отдано: файлов 2, частей 2',
    ]);
  });

  it('каталога уже нет — строка в журнал, остальное идёт', async () => {
    const dir = `${home().path}/нет`;

    const { parts, said } = await pass(FILES, { [dir]: 'ann/завод' });

    expect(parts[0]?.projects).toEqual([{ dir, project: 'ann/завод' }]);
    expect(said).toEqual([
      `нет каталога ${dir}: поправь настройку`,
      'отдано: файлов 2, частей 2',
    ]);
  });
});

describe('команда агента', () => {
  const AT = 1_800_000_000_000;
  const KEY = 'key-7f';
  const ZAVOD = 'Ann Studio/Завод';
  const OPEN = [
    {
      projectId: 'x',
      address: ZAVOD,
      stages: [
        { stage: 2, name: 'Склад', state: 'submitted' },
        { stage: 5, name: 'Цех', state: 'started' },
        { stage: 7, name: 'Показ', state: 'next' },
      ],
    },
    {
      projectId: 'y',
      address: 'ann/сад',
      stages: [
        { stage: 1, name: 'Грядки', state: 'started' },
        { stage: 4, name: 'Полив', state: 'started' },
      ],
    },
    { projectId: 'z', address: 'ann/дом', stages: [] },
  ];
  const ALL = `${ZAVOD}, ann/сад, ann/дом`;
  let asked: (string | null)[];

  beforeEach(async () => {
    asked = [];
    answer = (request) => {
      const { pathname } = new URL(request.url);
      asked.push(
        `${request.method} ${pathname}`,
        request.headers.get('authorization'),
      );
      return Response.json({ ok: true, value: OPEN });
    };
    await configure({
      '/w/zavod': 'ann studio/завод',
      '/w/zavod/sad/': 'ann/сад',
      '/w/old': 'ann/старый',
    });
  });

  const configure = (projects: object) =>
    Bun.write(
      home().file('.config/polis-client/config.json'),
      JSON.stringify({ url: address(), key: KEY, projects }),
    );

  /** Команда из каталога: код, вывод, отказ и метка, если она есть. */
  async function polis(cwd: string, ...args: string[]) {
    const out: string[] = [];
    const err: string[] = [];
    const code = await run(args, {
      home: home().path,
      cwd,
      now: () => AT,
      log: (line) => out.push(line),
      fail: (line) => err.push(line),
      stdin: async () => '',
    });
    expect(out.concat(err).join()).not.toContain(KEY);
    const [first = ''] = out;
    const mark = first.startsWith('polis-work ')
      ? JSON.parse(first.slice('polis-work '.length))
      : undefined;
    return { code, said: out.slice(mark ? 1 : 0), err: err.join('\n'), mark };
  }

  it('одна строка — метка и ответ: проект по каталогу, единственная идущая стадия — и в метке', async () => {
    expect(await polis('/w/zavod/src', 'work', 'Печь греет.')).toEqual({
      code: 0,
      mark: { v: 1, at: AT, project: ZAVOD, stage: 5, text: 'Печь греет.' },
      said: [`записано: ${ZAVOD}, стадия 5 «Цех»`],
      err: '',
    });
    expect(asked).toEqual(['GET /projects', `Bearer ${KEY}`]);
  });

  it('вложенный каталог важнее внешнего, похожее имя — не вложенный', async () => {
    const inner = await polis('/w/zavod/sad', 'work', 'Полито');
    expect(inner.mark.project).toBe('ann/сад');

    const beside = await polis('/w/zavod-2', 'work', 'Полито');
    expect(beside).toMatchObject({ code: 1, mark: undefined, said: [] });
    expect(beside.err).toBe(
      `каталог /w/zavod-2 не записан за проектом: назови --project; есть: ${ALL}`,
    );
  });

  it('проект, стадия и помеха названы — всё в метке', async () => {
    const said = await polis(
      '/w/zavod',
      ...['work', '--project', ' ANN/Сад ', 'Полито', '--stage', '4'],
      ...['--blocker', 'Ждём насос'],
    );

    expect(said).toEqual({
      code: 0,
      mark: {
        v: 1,
        at: AT,
        project: 'ann/сад',
        explicit: true,
        stage: 4,
        text: 'Полито',
        blocker: 'Ждём насос',
      },
      said: ['записано: ann/сад, стадия 4 «Полив»'],
      err: '',
    });
  });

  it('стадия не названа, а идёт не одна — записано, и сказано, как назвать', async () => {
    const several = await polis('/w/zavod/sad', 'work', 'Полито');
    expect(several.mark).not.toHaveProperty('stage');
    expect(several.said).toEqual([
      'записано: ann/сад, без стадии — идут 1 «Грядки», 4 «Полив»: знаешь какая — повтори с --stage',
    ]);

    const none = await polis('/w', 'work', 'Крыша', '--project', 'ann/дом');
    expect(none.said).toEqual(['записано: ann/дом, без стадии']);
  });

  it('кавычки, переводы строк и обратная черта — метка одной строкой, текст цел', async () => {
    const text = 'Кнопка «Войти» и "Выйти".\r\nГотово \\ не выпущено.\n\tДа';

    const { mark } = await polis('/w/zavod', 'work', `\n${text} `);

    expect(mark.text).toBe(text);
  });

  it.each([
    [['--project', 'завод'], `нет проекта «завод»; есть: ${ALL}`],
    [
      ['--stage', '9'],
      `у ${ZAVOD} нет стадии «9»; есть: 2 «Склад», 5 «Цех», 7 «Показ»`,
    ],
    [
      ['--stage', 'Цех'],
      `у ${ZAVOD} нет стадии «Цех»; есть: 2 «Склад», 5 «Цех», 7 «Показ»`,
    ],
    [
      ['--project', 'ann/дом', '--stage', '1'],
      'у ann/дом нет стадии «1»; есть: ни одной',
    ],
  ])('%j — отказ, что можно, и метки нет', async (args, reason) => {
    expect(await polis('/w/zavod', 'work', 'Печь', ...args)).toEqual({
      code: 1,
      mark: undefined,
      said: [],
      err: reason,
    });
  });

  it('проекта из настройки среди открытых нет — отказ', async () => {
    const { code, err } = await polis('/w/old', 'work', 'Печь');

    expect([code, err]).toEqual([1, `нет проекта «ann/старый»; есть: ${ALL}`]);
  });

  it.each([
    [['work'], 'нужен текст'],
    [['work', ' \n'], 'нужен текст'],
    [['work', 'Печь', 'греет'], 'текст — в кавычках'],
    [['work', 'Печь', '--stag', '5'], 'не разобрал «--stag»: такого ключа нет'],
    [
      ['work', '- печь греет'],
      'не разобрал «- печь греет»: такого ключа нет, а текст с «-» не начинай\n\n',
    ],
    [['work', 'Печь', '--blocker', '- насос'], 'не разобрал «- насос»'],
    [['work', 'Печь', '--stage'], 'у ключа нет значения\n\n'],
    [['work', 'Печь', '--blocker', '--stage', '5'], 'у ключа нет значения\n\n'],
    [['wrok', 'Печь'], 'не разобрал'],
    [['--stage', '5'], 'не разобрал'],
  ])('%j — отказ с подсказкой, polis не спрошен', async (args, reason) => {
    const { code, mark, said, err } = await polis('/w/zavod', ...args);

    expect([code, mark, said, asked]).toEqual([1, undefined, [], []]);
    expect(err).toStartWith(reason);
    expect(err).toContain('polis work "');
  });

  it('пустая помеха — будто не названа', async () => {
    const { mark } = await polis('/w/zavod', 'work', 'Печь', '--blocker', ' ');

    expect(mark).not.toHaveProperty('blocker');
  });

  describe('polis не проверил', () => {
    const later = 'polis не ответил, проверю позже';
    beforeEach(() => server.stop(true));

    it('нет сети — записано по настройке, код 0', async () => {
      const { code, mark, said } = await polis('/w/zavod', 'work', 'Печь');

      expect([code, mark.project]).toEqual([0, 'ann studio/завод']);
      expect(said).toEqual([`записано: ann studio/завод — ${later}`]);
      const args = ['--project', 'ANN/сад', '--stage', '4'];
      const named = await polis('/w/zavod', 'work', 'Печь', ...args);
      expect(named.mark).toMatchObject({ project: 'ann/сад', stage: 4 });
      expect(named.said).toEqual([`записано: ann/сад, стадия 4 — ${later}`]);
    });

    it('проекта нет и в настройке — записано как назван: имя проверит приём', async () => {
      const args = ['--project', ' ann/баня ', '--stage', '2'];
      const { code, mark, said } = await polis('/w', 'work', 'Печь', ...args);

      expect([code, mark.project, mark.stage]).toEqual([0, 'ann/баня', 2]);
      expect(said).toEqual([`записано: ann/баня, стадия 2 — ${later}`]);
    });

    it.each([
      [
        ['--project', ' '],
        'нет проекта «»; есть: ann studio/завод, ann/сад, ann/старый',
      ],
      [['--stage', 'Цех'], 'у ann studio/завод нет стадии «Цех»: нужен номер'],
    ])('%j — отказ', async (args, reason) => {
      const { code, mark, err } = await polis('/w/zavod', 'work', 'x', ...args);

      expect([code, mark, err]).toEqual([1, undefined, reason]);
    });
  });

  it('ответ не тот — записано, и сказано, что ответил polis', async () => {
    answer = () => new Response('<html>', { status: 401 });

    const { code, mark, said } = await polis('/w/zavod', 'work', 'Печь');

    expect([code, mark.text]).toEqual([0, 'Печь']);
    expect(said).toEqual([
      'записано: ann studio/завод — polis ответил 401, проверю позже',
    ]);
    const other = await polis('/w', 'work', 'Печь', '--project', 'ann/баня');
    expect([other.code, other.mark.project]).toEqual([0, 'ann/баня']);
  });

  it('polis молчит — ждём пять секунд, не дольше', async () => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    const spy = spyOn(AbortSignal, 'timeout').mockImplementation(() =>
      timeout(50),
    );
    answer = () => new Promise(() => {});

    const { code, said } = await polis('/w/zavod', 'work', 'Печь');

    expect(spy.mock.calls).toEqual([[5000]]);
    spy.mockRestore();
    expect(code).toBe(0);
    expect(said[0]).toEndWith('polis не ответил, проверю позже');
  });

  it('projects — по строке на проект, свой помечен', async () => {
    expect(await polis('/w/zavod/src', 'projects')).toMatchObject({
      code: 0,
      said: [
        `${ZAVOD} (этот каталог): 2 «Склад» — сдана, 5 «Цех» — идёт, 7 «Показ» — дальше`,
        'ann/сад: 1 «Грядки» — идёт, 4 «Полив» — идёт',
        'ann/дом: непринятых стадий нет',
      ],
      err: '',
    });

    await server.stop(true);
    expect(await polis('/w/zavod', 'projects')).toMatchObject({
      code: 1,
      said: [],
      err: 'polis не ответил; в настройке: ann studio/завод, ann/сад, ann/старый',
    });
  });

  it('--help — без настройки и сети', async () => {
    await Bun.file(home().file('.config/polis-client/config.json')).delete();

    for (const args of [['--help'], ['-h'], ['help'], ['work', '--help']]) {
      const { code, said, err } = await polis('/w', ...args);
      expect([args, code, err]).toEqual([args, 0, '']);
      expect(said.join()).toContain('--blocker');
    }
    expect(asked).toEqual([]);

    const { code, err } = await polis('/w', 'work', 'Печь');
    expect([code, err]).toEqual([3, expect.stringContaining('нет файла')]);
  });
});
