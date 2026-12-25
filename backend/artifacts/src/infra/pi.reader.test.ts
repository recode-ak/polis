import { describe, expect, it } from 'bun:test';
import { PiReader } from './pi.reader';

// Формат файла — docs/session-format.md пакета pi-coding-agent; всё выдумано.

const CWD = '/home/ann/w/school';
const at = (second: number) => Date.UTC(2027, 0, 11, 5, 0, second);
const iso = (second: number) => new Date(at(second)).toISOString();

const header = (cwd: string = CWD) => ({
  type: 'session',
  version: 3,
  id: 'сессия-1',
  timestamp: iso(0),
  cwd,
});
const entry = (second: number, type: string, fields: object = {}) => ({
  type,
  id: `e${second}`,
  parentId: null,
  timestamp: iso(second),
  ...fields,
});
const message = (second: number, role: string, content: unknown) =>
  entry(second, 'message', { message: { role, content } });
const user = (second: number, content: unknown) =>
  message(second, 'user', content);
const agent = (second: number, ...content: object[]) =>
  message(second, 'assistant', content);
const said = (words: string) => ({ type: 'text', text: words });
const tool = (name: string, args: object) => ({
  type: 'toolCall',
  id: 'c1',
  name,
  arguments: args,
});

const text = (...rows: (object | string)[]) =>
  rows
    .map((r) => `${typeof r === 'string' ? r : JSON.stringify(r)}\n`)
    .join('');
const read = (...rows: (object | string)[]) =>
  new PiReader().read(text(...rows));

describe('PiReader: реплика', () => {
  it('строкой и блоками — реплика с клавиатуры, текст через перевод строки', () => {
    const { lines } = read(
      header(),
      user(1, 'привет'),
      user(2, [said('раз'), { type: 'image', data: 'AA' }, said('два')]),
    );
    expect(lines.map(({ line, at, reply }) => [line, at, reply])).toEqual([
      ['e1', at(1), { source: 'human', text: 'привет' }],
      ['e2', at(2), { source: 'human', text: 'раз\nдва' }],
    ]);
  });

  it('раскрытый навык свёрнут до имени, слова рядом целы', () => {
    const skill = (name: string) =>
      `<skill name="${name}" location="/s/${name}">\nтекст навыка\n</skill>`;
    const { lines } = read(
      user(1, `${skill('review')}\n\nпроверь вход`),
      user(2, `${skill('a')} и ${skill('b')}`),
    );
    expect(lines.map(({ reply }) => reply?.text)).toEqual([
      '[скил review]\n\nпроверь вход',
      '[скил a] и [скил b]',
    ]);
  });
});

describe('PiReader: вложенное в реплику', () => {
  const file = (name: string, body: string) =>
    `<file name="/w/alien/${name}">\n${body}\n</file>\n`;
  const replies = (...words: string[]) =>
    read(...words.map((said, i) => user(i + 1, said))).lines.map(
      ({ reply }) => reply?.text,
    );

  it('файл из `pi @файл` — до `[файл]`: ни содержимого, ни пути', () => {
    const image = '<file name="/w/alien/a.png"></file>\n';
    expect(
      replies(
        `${file('secret.ts', 'тайный код')}почини`,
        `глянь\n${file('a.ts', 'раз')}${image}${file('b.ts', 'два')}и всё`,
        image,
      ),
    ).toEqual(['[файл]\nпочини', 'глянь\n[файл]\nи всё', '[файл]\n']);
  });

  it('`</file>` внутри файла его хвоста не оставляет', () => {
    const body = 'до\n</file>\nтайный хвост\n<file name="x">\nещё';
    expect(replies(`${file('a.xml', body)}почини`)).toEqual(['[файл]\nпочини']);
  });

  it('`</skill>` внутри навыка его хвоста не оставляет', () => {
    const skill =
      '<skill name="a" location="/s/a">\nпиши </skill> так\nхвост\n</skill>';
    expect(replies(`${skill}\n\nдавай`)).toEqual(['[скил a]\n\nдавай']);
  });

  it('незакрытые блоки на 500 КБ — доли секунды, слова как есть', () => {
    const long = [
      '<skill name="a">'.repeat(32_000),
      '<skill name="a" location="/s">\n'.repeat(17_000),
      '<skill name="a" location="'.repeat(20_000),
      '<file name="a">'.repeat(34_000),
      `</file>${'<file name="a">'.repeat(34_000)}`,
    ];
    const started = performance.now();
    expect(replies(...long)).toEqual(long);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe('PiReader: запись агента', () => {
  const mark = (second: number) =>
    `polis-work ${JSON.stringify({ v: 1, at: at(second), project: 'studio/завод', text: 'раз' })}`;

  it('метка — только в выводе инструмента; сам вывод не взят', () => {
    const { lines } = read(
      user(1, mark(1)),
      agent(2, said(mark(2))),
      message(3, 'toolResult', [said(`тайный вывод\n${mark(3)}`)]),
    );
    expect(lines.map(({ notes }) => notes)).toEqual([
      undefined,
      undefined,
      [{ project: 'studio/завод', text: 'раз' }],
    ]);
    expect(JSON.stringify(lines)).not.toContain('тайный');
  });

  it('работа без путей помечена; сама запись — не работа', () => {
    const { lines } = read(
      agent(1, tool('bash', { command: 'bun test' })),
      agent(2, tool('bash', { command: 'polis work "раз"' })),
    );
    expect(lines.map(({ elsewhere }) => elsewhere)).toEqual([true, undefined]);
  });
});

describe('PiReader: копия сессии', () => {
  const older = (row: object) => ({ ...row, timestamp: iso(4) });
  const born = { ...header(), timestamp: iso(5) };
  const history = [
    older(user(1, 'прежняя')),
    older(agent(2, said('прежний ответ'))),
  ];
  const own = [user(5, 'в тот же миг'), user(6, 'новая')];
  const replies = (content: string, head?: string) => {
    const { lines, broken } = new PiReader().read(content, head);
    expect(broken).toEqual([]);
    return lines.map(({ reply }) => reply?.text);
  };

  it('строки старше заголовка — не ходы; с его моментом и позже — ходы', () => {
    const expected = ['в тот же миг', 'новая'];
    expect(replies(text(born, ...history, ...own))).toEqual(expected);
    // Заголовок в следующих частях приходит в `head`.
    expect(replies(text(...history, ...own), text(born))).toEqual(expected);
  });

  it('времени у заголовка нет или оно негодно — строки все', () => {
    for (const timestamp of [undefined, 'вчера']) {
      const rows = text({ ...born, timestamp }, ...history);
      expect(replies(rows)).toHaveLength(2);
    }
  });
});

describe('PiReader: работа агента', () => {
  it('слова — только текст ответа: ни размышлений, ни вызова, ни вывода', () => {
    const found = read(
      agent(
        1,
        { type: 'thinking', thinking: 'тайная мысль' },
        said('смотрю'),
        said(' '),
        tool('bash', { command: 'echo тайная команда' }),
      ),
      message(2, 'toolResult', [said('тайный вывод')]),
    );
    expect(found.lines.map(({ at, answers }) => [at, answers])).toEqual([
      [at(1), ['смотрю']],
      [at(2), []],
    ]);
    expect(found.lines.every(({ reply }) => reply === undefined)).toBe(true);
    expect(JSON.stringify(found)).not.toMatch(/тайн/);
  });

  it('пути — из правок, чтения, cd и git; относительные — от каталога заголовка', () => {
    const { lines } = read(
      header(),
      agent(
        1,
        tool('read', { path: '/w/chron/README.md' }),
        tool('grep', { pattern: 'x', path: 'src' }),
        tool('edit', { path: '/w/chron/a.ts', edits: [] }),
        tool('write', { path: '~/c.ts', content: 'a' }),
        tool('bash', { command: 'cd /w/chron && git status' }),
        tool('bash', { command: 'git log' }),
        tool('bash', { command: 'bun test', path: '/w/not-a-file' }),
        tool('bash', {}),
        tool('find', { pattern: '*' }),
        tool('read', { path: 5 }),
        tool('read', { path: '' }),
        { type: 'toolCall', name: 'edit' },
      ),
    );
    expect(lines[0]?.actions).toEqual([
      { path: '/w/chron/README.md', kind: 'read' },
      { path: `${CWD}/src`, kind: 'read' },
      { path: '/w/chron/a.ts', kind: 'edit' },
      { path: '/home/ann/c.ts', kind: 'edit' },
      { path: '/w/chron', kind: 'shell' },
      { path: CWD, kind: 'shell' },
    ]);
  });
});

describe('PiReader: `@` перед путём', () => {
  it('снимается один, как делает pi, — до дома и каталога запуска', () => {
    const { lines } = read(
      header(),
      agent(
        1,
        tool('edit', { path: '@/w/alien/a.ts' }),
        tool('edit', { path: '@polis/a.ts' }),
        tool('read', { path: '@@b.ts' }),
        tool('read', { path: '@~/c.ts' }),
        tool('read', { path: 'd@e.ts' }),
        tool('read', { path: '@' }),
      ),
    );
    expect(lines[0]?.actions.map(({ path }) => path)).toEqual([
      '/w/alien/a.ts',
      `${CWD}/polis/a.ts`,
      `${CWD}/@b.ts`,
      '/home/ann/c.ts',
      `${CWD}/d@e.ts`,
    ]);
  });
});

describe('PiReader: прочие строки', () => {
  it('другие роли и типы — ни строк, ни битых; их слов нет', () => {
    const word = 'посторонние слова';
    const found = read(
      header(),
      message(1, 'system', word),
      entry(2, 'message', {
        message: { role: 'bashExecution', command: word, output: word },
      }),
      message(3, 'custom', word),
      entry(4, 'compaction', { summary: word }),
      entry(5, 'branch_summary', { fromId: 'e1', summary: word }),
      entry(6, 'context_edit', { targetId: 'e1', replacement: word }),
      entry(7, 'usage', { kind: 'cache_warm' }),
      entry(8, 'custom', { customType: 'x', data: word }),
      entry(9, 'custom_message', { customType: 'x', content: word }),
      entry(10, 'label', { targetId: 'e1', label: word }),
      entry(11, 'model_change', { modelId: 'm' }),
      entry(12, 'незнакомое', { message: { role: 'user', content: word } }),
      { type: 'session_info', name: word },
    );
    expect(found.lines).toEqual([]);
    expect(found.broken).toEqual([]);
    expect(JSON.stringify(found)).not.toContain(word);
  });
});

describe('PiReader: каталог запуска', () => {
  const call = agent(1, tool('read', { path: 'src/a.ts' }));
  const from = (content: string, head?: string) => {
    const { lines, launch } = new PiReader().read(content, head);
    return [lines[0]?.actions[0]?.path, launch];
  };

  it('из head — во второй части, где заголовка нет', () => {
    const head = text(header());
    expect(from(text(call), head)).toEqual([`${CWD}/src/a.ts`, CWD]);
  });

  it('head главнее строки session самой части', () => {
    const head = JSON.stringify(header('/w/head'));
    const got = from(text(header('/w/part'), call), head);
    expect(got).toEqual(['/w/head/src/a.ts', '/w/head']);
  });

  it('без head — из строки session части, и у битого head тоже', () => {
    const content = text(header(), call);
    const expected = [`${CWD}/src/a.ts`, CWD];
    expect(from(content)).toEqual(expected);
    expect(from(content, '{"type":"sess')).toEqual(expected);
    expect(from(content, 'null')).toEqual(expected);
  });

  it('не назван нигде — путь от корня и без launch', () => {
    const found = new PiReader().read(text(call), '');
    expect(found.lines[0]?.actions[0]?.path).toBe('/src/a.ts');
    expect('launch' in found).toBe(false);
  });
});

it('PiReader: брошенная ветка — такие же ходы, по порядку файла', () => {
  const child = (parentId: string, row: object) => ({ ...row, parentId });
  const { lines } = read(
    header(),
    user(1, 'общая'),
    child('e1', agent(2, said('общий ответ'))),
    child('e2', user(3, 'ветка А')),
    child('e3', agent(4, said('сделал А'))),
    child('e2', entry(5, 'branch_summary', { summary: 'пересказ А' })),
    child('e5', user(6, 'ветка Б')),
    child('e6', agent(7, said('сделал Б'))),
  );
  expect(lines.map(({ reply, answers }) => reply?.text ?? answers[0])).toEqual([
    'общая',
    'общий ответ',
    'ветка А',
    'сделал А',
    'ветка Б',
    'сделал Б',
  ]);
});

describe('PiReader: файл', () => {
  it('реплика без номера или с негодным временем — битая, соседние целы', () => {
    const rows = [
      { ...user(1, 'а'), id: undefined },
      { ...user(2, 'б'), timestamp: 'вчера' },
      user(3, 'в'),
    ];
    const { lines, broken } = read(...rows);
    expect(broken).toEqual([0, Buffer.byteLength(text(rows[0] as object))]);
    expect(lines.map(({ reply }) => reply?.text)).toEqual(['в']);
  });

  it('message без content или не объектом разбор не роняет', () => {
    const { lines, broken } = read(
      entry(1, 'message'),
      entry(2, 'message', { message: 'строкой' }),
      entry(3, 'message', { message: { role: 'user' } }),
      entry(4, 'message', { message: { role: 'assistant' } }),
      message(5, 'assistant', [null, 5]),
    );
    expect(lines.map(({ line }) => line)).toEqual(['e3', 'e4', 'e5']);
    expect(broken).toEqual([]);
  });
});
