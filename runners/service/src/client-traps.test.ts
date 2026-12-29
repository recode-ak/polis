import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { App } from '@polis/assembly';
import { run } from '@polis/client';
import { MemoryLogger, testUuid, useTempDir } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { IntakeKeys } from './intake-keys';
import { IntakeServer } from './intake-server';

// `polis trap` против настоящего приёма: пути, имена полей и отказы у клиента
// написаны руками, и сходятся ли они с приложением, видно только здесь.

const [ANNA, OLEG] = [testUuid('anna'), testUuid('oleg')];
const KEYS = { anna: 'a'.repeat(43), oleg: 'b'.repeat(43) };
const NOW = Date.UTC(2026, 11, 29, 9);
const TEXT = 'bash: line 1: bun: command not found';
/** Похож на ключ, но выдуман. */
const SECRET = `ghp_${'x1'.repeat(18)}`;

const data = useTempDir('client-traps-data-');
const home = useTempDir('client-traps-home-');
let intake: IntakeServer;

beforeEach(() => {
  const people = [
    person({ uuid: ANNA, name: 'Анна', telegramId: 1 }),
    person({ uuid: OLEG, name: 'Олег', telegramId: 2 }),
  ];
  const app = new App(
    { mode: 'test', dataDir: data().path, users: { people } },
    { logger: new MemoryLogger(), clock: () => NOW },
  );
  const keys = IntakeKeys.parse(`${KEYS.anna}:${ANNA},${KEYS.oleg}:${OLEG}`);
  intake = IntakeServer.start(app, { port: 0, keys }, new MemoryLogger());
});
afterEach(() => intake.stop());

/** Команда человека: код и всё напечатанное. */
async function trap(who: keyof typeof KEYS, args: string[], stdin = '') {
  await Bun.write(
    home().file('.config/polis-client/config.json'),
    JSON.stringify({
      url: intake.url,
      key: KEYS[who],
      projects: { '/w': 'a/b' },
    }),
  );
  const out: string[] = [];
  const code = await run(['trap', ...args], {
    ...{ home: home().path, cwd: '/w', now: () => NOW },
    log: (line) => out.push(line),
    fail: (line) => out.push(line),
    stdin: async () => stdin,
  });
  return [code, out.join('\n')] as const;
}

const add = (...more: string[]) => [
  ...['add', 'ssh: bun не найден', '--symptom', TEXT],
  ...['--cause', 'ssh не читает .bashrc', '--fix', 'полный путь к bun'],
  ...more,
];
const noOf = (said: string) => /K-\d{8}-\w{4}/.exec(said)?.[0] ?? '';

describe('polis trap — от команды до базы', () => {
  it('записал один — другому подсказано, он поправил и убрал', async () => {
    expect(await trap('oleg', ['find', TEXT])).toEqual([0, 'ничего похожего']);
    const [, said] = await trap('anna', add('--symptom', `x ${SECRET}`));
    const no = noOf(said);
    expect(said).toBe(`записано: ${no}; вырезано: токен — 1`);

    const failure = JSON.stringify({
      ...{ session_id: 's', tool_name: 'Bash', tool_input: { command: 'x' } },
      error: `Exit code 127\n${TEXT}`,
    });
    const [, hinted] = await trap('oleg', ['hint'], failure);
    expect(JSON.parse(hinted).hookSpecificOutput.additionalContext).toContain(
      'полный путь к bun',
    );

    const edit = ['edit', no, '--symptom', 'zsh: command not found: bun'];
    expect(await trap('oleg', edit)).toEqual([0, `поправлено: ${no}`]);
    const [, whole] = await trap('anna', ['show', no]);
    expect(whole).toContain('  zsh: command not found: bun');
    expect(whole).toContain(
      'Записал: Анна, 2026-12-29; правил: Олег, 2026-12-29; открывали: 1',
    );
    expect(whole).not.toContain(SECRET);

    await trap('oleg', ['stale', no, '--why', 'bun в /usr/local/bin']);
    expect(await trap('anna', ['find', TEXT])).toEqual([0, 'ничего похожего']);
    expect((await trap('anna', ['show', no]))[1]).toContain(
      'УСТАРЕЛА (Олег, 2026-12-29): bun в /usr/local/bin',
    );
  });

  it('похожая — не записано, пока не сказано, что другая', async () => {
    const no = noOf((await trap('anna', add()))[1]);
    const [code, said] = await trap('oleg', add());
    expect(code).toBe(1);
    expect(said).toStartWith(`не записано, похожая уже есть:\n${no}  ssh`);
    expect((await trap('oleg', add('--another')))[1]).toStartWith('записано: ');
  });

  it('отказы — словами', async () => {
    const none = 'K-20200101-aaaa';
    const missing = 'нет ловушки с таким номером';
    expect(await trap('anna', ['show', none])).toEqual([1, missing]);
    const stale = await trap('anna', ['stale', none, '--why', 'x']);
    expect(stale).toEqual([1, `${missing}: не записано`]);

    const long = await trap('anna', add('--fix', 'я'.repeat(4001)));
    expect(long[0]).toBe(1);
    expect(long[1]).toMatch(/^fix — .+: не записано$/);
    const many = Array.from({ length: 10 }, (_, at) => [
      '--symptom',
      `вид ${at}`,
    ]);
    const no = noOf((await trap('anna', add()))[1]);
    expect(await trap('anna', ['edit', no, ...many.flat()])).toEqual([
      1,
      'симптомов стало бы больше десяти: не записано',
    ]);
  });
});
