import { describe, expect, it } from 'bun:test';
import { join, resolve } from 'node:path';
import { PiRoleRun, PiUsage, ProcessTree, RunWatch } from './pi-role';

const assistant = (usage: object, text = '', stopReason = 'stop') =>
  JSON.stringify({
    type: 'message_end',
    message: {
      role: 'assistant',
      stopReason,
      usage,
      content: text ? [{ type: 'text', text }] : [],
    },
  });

const usage = (
  input: number,
  cacheRead: number,
  output: number,
  cost: number,
) => ({
  input,
  cacheRead,
  output,
  totalTokens: input + cacheRead + output,
  cost: { total: cost },
});

describe('PiUsage.fromJsonl', () => {
  it('суммирует usage ассистента и берёт последний непустой текст', () => {
    const jsonl = [
      JSON.stringify({ type: 'session' }),
      assistant(usage(100, 0, 10, 0.01), 'первый'),
      JSON.stringify({
        type: 'turn_end',
        message: { role: 'assistant', usage: usage(999, 0, 0, 9) },
      }),
      assistant(usage(10, 90, 5, 0.002)),
      assistant(usage(5, 195, 20, 0.003), 'итог'),
      'не json',
    ].join('\n');

    const u = PiUsage.fromJsonl(jsonl);

    expect(u.turns).toBe(3);
    expect(u.input).toBe(115);
    expect(u.cacheRead).toBe(285);
    expect(u.output).toBe(35);
    expect(u.cost).toBeCloseTo(0.015, 6);
    expect(u.hitRate).toBe(71);
    expect(u.answer).toBe('итог');
    expect(u.error).toBeUndefined();
  });

  it('ошибка провайдера в последнем ходе — в error (например, кончился баланс)', () => {
    const jsonl = [
      assistant(usage(10, 0, 1, 0.001), 'шаг'),
      JSON.stringify({
        type: 'message_end',
        message: {
          role: 'assistant',
          stopReason: 'error',
          errorMessage: '402: Insufficient Balance',
          usage: usage(0, 0, 0, 0),
          content: [],
        },
      }),
    ].join('\n');

    expect(PiUsage.fromJsonl(jsonl).error).toBe('402: Insufficient Balance');
  });

  it('misses — ходы после первого, где некэшированный вход больше кэшированного', () => {
    const jsonl = [
      assistant(usage(9000, 0, 1, 0)),
      assistant(usage(500, 9000, 1, 0)),
      assistant(usage(8000, 2000, 1, 0)),
      assistant(usage(300, 10000, 1, 0)),
    ].join('\n');

    expect(PiUsage.fromJsonl(jsonl).misses).toBe(1);
  });

  it('пустой вывод — нули, без деления на ноль', () => {
    const u = PiUsage.fromJsonl('');
    expect(u.turns).toBe(0);
    expect(u.hitRate).toBe(0);
    expect(u.answer).toBe('');
  });
});

describe('PiRoleRun.roleFile', () => {
  const root = resolve(import.meta.dir, '..');
  const run = (role: string, cwd: string) =>
    new PiRoleRun({
      role,
      promptFile: 'prompt.md',
      model: 'deepseek/deepseek-flash',
      label: 'l',
      cwd,
      extensions: true,
      continuing: false,
    });

  it('роль — из polis, даже если --cwd в чужом репо', () => {
    expect(
      run('documentarian', '/home/nur/dev/gis-expert/dmg/dmg-ui').roleFile,
    ).toBe(join(root, '.pi/agents/documentarian.md'));
  });

  it('неизвестная роль — отказ до запуска pi', async () => {
    await expect(run('нет-такой', root).run()).rejects.toThrow('нет-такой');
  });
});

describe('PiRoleRun.checkLabel', () => {
  const files = ['F5-s0.0.jsonl', 'F5-s0.1.jsonl', 'F5-s0-fix.0.jsonl'];

  it('занятая метка без --continue — отказ: иначе pi продолжит чужую сессию', () => {
    expect(() => PiRoleRun.checkLabel('F5-s0', files, false)).toThrow(
      '--continue',
    );
  });

  it('занятая метка с --continue — доработка той же сессии', () => {
    expect(() => PiRoleRun.checkLabel('F5-s0', files, true)).not.toThrow();
  });

  it('свободная метка — запуск; префикс чужой метки её не занимает', () => {
    expect(() => PiRoleRun.checkLabel('F5', files, false)).not.toThrow();
  });

  it('--continue со свободной меткой — отказ: продолжать нечего', () => {
    expect(() => PiRoleRun.checkLabel('uf-F5', files, true)).toThrow('uf-F5');
  });
});

describe('RunWatch', () => {
  const MIN = 60_000;
  const watch = () => new RunWatch({ stallMs: 10 * MIN, limitMs: 45 * MIN }, 0);

  it('журнал растёт — запуск жив', () => {
    const w = watch();
    expect(w.verdict(5 * MIN, 100)).toBeUndefined();
    expect(w.verdict(14 * MIN, 200)).toBeUndefined();
  });

  it('журнал не растёт дольше stallMs — stalled (висит команда инструмента)', () => {
    const w = watch();
    expect(w.verdict(1 * MIN, 100)).toBeUndefined();
    expect(w.verdict(10 * MIN, 100)).toBeUndefined();
    expect(w.verdict(11 * MIN + 1, 100)).toBe('stalled');
  });

  it('пустой журнал с самого старта тоже считается застоем', () => {
    expect(watch().verdict(10 * MIN + 1, 0)).toBe('stalled');
  });

  it('общий предел — timeout, даже если журнал растёт', () => {
    const w = watch();
    for (let m = 1; m <= 45; m++) w.verdict(m * MIN, m);
    expect(w.verdict(45 * MIN + 1, 46)).toBe('timeout');
  });
});

describe('ProcessTree.descendants', () => {
  it('потомки на любой глубине, листья раньше родителей; чужие ветки — нет', () => {
    // pi(10) → bash(11, своя группа) → rev(12); pi → node(13); чужой 20 → 21
    const table = [
      { pid: 10, ppid: 1 },
      { pid: 11, ppid: 10 },
      { pid: 12, ppid: 11 },
      { pid: 13, ppid: 10 },
      { pid: 20, ppid: 1 },
      { pid: 21, ppid: 20 },
    ];
    const order = new ProcessTree(table).descendants(10);
    expect([...order].sort()).toEqual([11, 12, 13]);
    expect(order.indexOf(12)).toBeLessThan(order.indexOf(11));
  });

  it('без потомков — пусто', () => {
    expect(new ProcessTree([{ pid: 10, ppid: 1 }]).descendants(10)).toEqual([]);
  });
});
