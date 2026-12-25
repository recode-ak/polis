import { describe, expect, it } from 'bun:test';
import { ClaudeCodeReader } from './claude-code.reader';

// Случаи разбора ходов — из chronicle, src/adapters/claude-code.test.ts;
// источник реплики, вложения, битые строки и байты — новые.

const CWD = '/home/ann/w/school';
const at = (second: number) => Date.UTC(2027, 0, 11, 5, 0, second);
const iso = (second: number) => new Date(at(second)).toISOString();

const row = (second: number, fields: object) => ({
  uuid: `u${second}`,
  timestamp: iso(second),
  cwd: CWD,
  ...fields,
});
const user = (second: number, content: unknown, fields: object = {}) =>
  row(second, { type: 'user', message: { content }, ...fields });
const human = (second: number, content: unknown) =>
  user(second, content, { origin: { kind: 'human' } });
const agent = (second: number, ...content: object[]) =>
  row(second, { type: 'assistant', message: { content } });
const queued = (second: number, kind: string, prompt: unknown) =>
  row(second, {
    type: 'attachment',
    attachment: { type: 'queued_command', prompt, origin: { kind } },
  });
const tool = (name: string, input: object) => ({
  type: 'tool_use',
  name,
  input,
});

const text = (...rows: (object | string)[]) =>
  rows
    .map((r) => `${typeof r === 'string' ? r : JSON.stringify(r)}\n`)
    .join('');
const read = (...rows: (object | string)[]) =>
  new ClaudeCodeReader().read(text(...rows));

describe('ClaudeCodeReader: реплика', () => {
  it('с клавиатуры и через канал — реплика, с источником; канал — и при isMeta', () => {
    const { lines } = read(
      human(0, 'привет'),
      user(1, 'с телефона', { isMeta: true, origin: { kind: 'channel' } }),
      human(2, [
        { type: 'text', text: 'раз' },
        { type: 'image' },
        { type: 'text', text: 'два' },
      ]),
    );
    expect(lines.map(({ line, at, reply }) => [line, at, reply])).toEqual([
      ['u0', at(0), { source: 'human', text: 'привет' }],
      ['u1', at(1), { source: 'channel', text: 'с телефона' }],
      ['u2', at(2), { source: 'human', text: 'раз\nдва' }],
    ]);
  });

  it('посланная посреди работы — тоже, с пометкой', () => {
    const { lines } = read(
      queued(0, 'human', 'и тесты'),
      queued(1, 'channel', [{ type: 'text', text: 'и линтер' }]),
    );
    expect(lines.map(({ reply }) => reply)).toEqual([
      { source: 'human', text: 'и тесты' },
      { source: 'channel', text: 'и линтер' },
    ]);
  });

  it('другой агент, уведомление, продолжение, команда окна, запуск без окна, сжатие и прочие вложения — не реплика', () => {
    const { lines, broken } = read(
      user(0, 'от агента', { isMeta: true, origin: { kind: 'peer' } }),
      user(1, 'задача кончилась', { origin: { kind: 'task-notification' } }),
      user(2, 'дальше', {
        isMeta: true,
        origin: { kind: 'auto-continuation' },
      }),
      user(3, '<command-name>/clear</command-name>'),
      user(4, '<local-command-stdout>x</local-command-stdout>'),
      user(5, 'сделай', { promptSource: 'sdk' }),
      user(6, 'пересказ', { isCompactSummary: true }),
      queued(7, 'peer', 'от агента'),
      queued(8, 'task-notification', 'кончилась'),
      row(9, { type: 'attachment', attachment: { type: 'environment' } }),
      row(10, {
        type: 'attachment',
        attachment: { type: 'file', prompt: 'файл', origin: { kind: 'human' } },
      }),
      { type: 'mode', mode: 'default' },
    );
    expect(lines).toEqual([]);
    expect(broken).toEqual([]);
  });
});

describe('ClaudeCodeReader: работа агента', () => {
  it('слова — только текст ответа: ни размышлений, ни вызова, ни вывода', () => {
    const { lines } = read(
      agent(
        0,
        { type: 'thinking', thinking: 'тайная мысль' },
        { type: 'text', text: 'смотрю' },
        { type: 'text', text: ' ' },
        { type: 'document', text: 'тайный документ' },
        tool('Bash', { command: 'echo тайная команда' }),
      ),
      user(1, [{ type: 'tool_result', content: 'тайный вывод' }]),
      user(2, [{ type: 'tool_result', content: 'и' }], {
        origin: { kind: 'human' },
      }),
    );
    expect(lines.map(({ at, answers }) => [at, answers])).toEqual([
      [at(0), ['смотрю']],
      [at(1), []],
      [at(2), []],
    ]);
    expect(lines.every(({ reply }) => reply === undefined)).toBe(true);
    expect(JSON.stringify(lines)).not.toMatch(/тайн/);
  });

  it('пути — из правок, чтения, cd и git', () => {
    const { lines } = read(
      agent(
        0,
        tool('Read', { file_path: '/w/chron/README.md' }),
        tool('Edit', { file_path: '/w/chron/a.ts', old_string: 'a' }),
        tool('MultiEdit', { file_path: '/w/chron/b.ts' }),
        tool('Write', { file_path: '~/c.ts' }),
        tool('Bash', { command: 'cd /w/chron && git status' }),
        tool('Grep', { pattern: 'x', path: 'src' }),
        tool('NotebookEdit', { notebook_path: '/n/a.ipynb' }),
        tool('Bash', { command: 'bun test' }),
        tool('Glob', { pattern: '*' }),
        tool('Read', { file_path: 5 }),
      ),
    );
    expect(lines[0]?.actions).toEqual([
      { path: '/w/chron/README.md', kind: 'read' },
      { path: '/w/chron/a.ts', kind: 'edit' },
      { path: '/w/chron/b.ts', kind: 'edit' },
      { path: '/home/ann/c.ts', kind: 'edit' },
      { path: '/w/chron', kind: 'shell' },
      { path: `${CWD}/src`, kind: 'read' },
      { path: '/n/a.ipynb', kind: 'edit' },
    ]);
  });
});

describe('ClaudeCodeReader: запись агента', () => {
  const mark = (second: number, words: string) =>
    `polis-work ${JSON.stringify({ v: 1, at: at(second), project: 'studio/завод', text: words })}`;
  const result = (content: unknown) => ({ type: 'tool_result', content });

  it('метка в выводе инструмента — запись, строкой и блоками; сам вывод не взят', () => {
    const { lines } = read(
      user(1, [result(`тайный вывод\n${mark(1, 'раз')}`)]),
      user(2, [
        result([{ type: 'text', text: mark(2, 'два') }]),
        result(mark(2, 'три')),
      ]),
    );
    expect(lines.map(({ notes }) => notes?.map(({ text }) => text))).toEqual([
      ['раз'],
      ['два', 'три'],
    ]);
    expect(JSON.stringify(lines)).not.toContain('тайный');
  });

  it('та же строка в реплике, в ответе и в старом выводе — не запись', () => {
    const { lines } = read(
      human(0, mark(0, 'раз')),
      agent(1, { type: 'text', text: mark(1, 'раз') }),
      user(2, [result(mark(-600, 'раз'))]),
    );
    expect(lines.map(({ notes }) => notes)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('работа, которой по путям не видно, помечена; сама запись — не работа', () => {
    const flags = (...calls: object[]) =>
      read(...calls.map((call, i) => agent(i, call))).lines.map(
        ({ elsewhere, actions }) => [elsewhere, actions.length],
      );
    expect(
      flags(
        tool('Bash', { command: 'bun test' }),
        tool('WebFetch', { url: 'https://host.test' }),
        tool('Read', { file_path: '/w/a.ts' }),
        tool('Bash', { command: 'cd /w/a && polis work "раз; два"' }),
        { type: 'text', text: 'готово' },
      ),
    ).toEqual([
      [true, 0],
      [true, 0],
      [undefined, 1],
      [undefined, 0],
      [undefined, 0],
    ]);
  });
});

it('ClaudeCodeReader: каталога у строки нет — путь от корня, а не от каталога сервера', () => {
  const call = tool('Read', { file_path: 'src/a.ts' });
  const { lines } = read({ ...agent(0, call), cwd: undefined });
  expect(lines[0]?.actions).toEqual([{ path: '/src/a.ts', kind: 'read' }]);
});

describe('ClaudeCodeReader: файл', () => {
  it('место строки — в байтах, а не в знаках; хвост без перевода строки не взят', () => {
    const first = JSON.stringify(human(0, 'привет, мир'));
    const second = JSON.stringify(human(1, 'дальше'));
    const { lines, end } = new ClaudeCodeReader().read(
      `${first}\n\n${second}\n{"type":"user","mes`,
    );
    const start = Buffer.byteLength(first) + 2;
    expect(lines.map(({ offset }) => offset)).toEqual([0, start]);
    expect(end).toBe(start + Buffer.byteLength(second) + 1);
  });

  it('битая строка — не JSON, не объект, реплика без номера или времени — посчитана, остальные целы', () => {
    const rows = [
      '{"type":"user"',
      'null',
      '5',
      '[]',
      { ...human(0, 'а'), uuid: undefined },
      { ...human(1, 'б'), timestamp: 'вчера' },
      human(2, 'в'),
    ];
    const { lines, broken } = read(...rows);
    const starts = rows.map((_, i) =>
      Buffer.byteLength(text(...rows.slice(0, i))),
    );
    expect(broken).toEqual(starts.slice(0, 6));
    expect(lines.map(({ reply }) => reply?.text)).toEqual(['в']);
  });

  it('незнакомая форма знакомой строки разбор не роняет', () => {
    const { lines } = read(
      agent(0),
      row(1, { type: 'assistant' }),
      row(2, { type: 'assistant', message: { content: [null, 5] } }),
      row(3, { type: 'assistant', message: { content: [tool('Read', {})] } }),
      row(4, {
        type: 'assistant',
        message: { content: [{ type: 'tool_use', name: 'Bash' }] },
      }),
      human(5, null),
      row(6, { type: 'attachment' }),
      row(7, { type: 'assistant', message: { content: 'строкой' } }),
    );
    expect(lines.map(({ line }) => line)).toEqual([
      'u0',
      'u1',
      'u2',
      'u3',
      'u4',
      'u5',
      'u7',
    ]);
    expect(lines.at(-1)?.answers).toEqual(['строкой']);
  });

  it('каталог запуска — первый названный', () => {
    const { launch } = read(
      { type: 'mode' },
      { ...human(0, 'а'), cwd: '/w/first' },
      { ...human(1, 'б'), cwd: '/w/second' },
    );
    expect(launch).toBe('/w/first');
    expect(read({ type: 'mode' }).launch).toBeUndefined();
  });

  it('пусто — ничего', () => {
    expect(new ClaudeCodeReader().read('')).toEqual({
      lines: [],
      end: 0,
      broken: [],
    });
  });
});
