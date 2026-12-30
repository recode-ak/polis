import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { useTempDir } from 'dmg-core/testing';
import { run } from './main';

// Дела против заглушки: сеть, разбор слов и отказы, которых настоящий приём
// по заказу не даст. С ним самим — runners/service/src/client-deeds.test.ts.

const KEY = 'key-7f';
const [PROJECT, GOAL, TWIN] = [
  '11111111-0000-4000-8000-000000000001',
  '3f2a91c0-0000-4000-8000-000000000002',
  '3f2a91c0-0000-4000-8000-000000000003',
] as const;
const home = useTempDir('client-deeds-');

type Asked = { path: string; input: Record<string, unknown> };
let asked: Asked[];
let goals: object[];
/** Ответ на запись; чтения отвечает сама заглушка. */
let answer: () => Response | Promise<Response>;
let server: Bun.Server<undefined>;

const ok = (value: unknown) => Response.json({ ok: true, value });
const refusal = (status: number, code: string, payload?: object) => () =>
  Response.json({ ok: false, error: { code, payload } }, { status });
const goal = (projectId: string, name: string) => ({
  ...{ projectId, name, goalId: PROJECT, state: 'open', step: 'started' },
  ...{ manager: { name: 'Анна' }, within: [{ projectId: PROJECT }] },
});

beforeEach(async () => {
  asked = [];
  goals = [goal(GOAL, 'Команда')];
  answer = () => ok({});
  server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      const path = new URL(request.url).pathname;
      const reads: Record<string, unknown> = {
        '/projects': [{ projectId: PROJECT, address: 'ann/дом', stages: [] }],
        '/deeds/project': { projectId: PROJECT, polis: { polisId: 'p' } },
        '/deeds/goals': goals,
        '/deeds/tasks': [],
      };
      if (reads[path]) return ok(reads[path]);
      const packed = new Uint8Array(await request.arrayBuffer());
      const text = new TextDecoder().decode(Bun.gunzipSync(packed));
      asked.push({ path, input: JSON.parse(text) });
      return answer();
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

async function polis(args: readonly string[], cwd = '/w') {
  const [out, err]: [string[], string[]] = [[], []];
  const code = await run([...args], {
    ...{ home: home().path, cwd, now: () => 0 },
    log: (line) => out.push(line),
    fail: (line) => err.push(line),
    stdin: async () => '',
  });
  expect(out.concat(err).join()).not.toContain(KEY);
  return { code, out: out.join('\n'), err: err.join('\n') };
}

describe('исход неизвестен', () => {
  /** Сколько ждали между попытками. */
  const waits = async (act: () => Promise<void>) => {
    const spy = spyOn(Bun, 'sleep').mockResolvedValue(undefined);
    await act();
    const calls = spy.mock.calls.flat();
    spy.mockRestore();
    return calls;
  };

  it('три раза то же самое с одним id, потом строка для повтора', async () => {
    answer = refusal(503, 'SERVICE_UNAVAILABLE');
    const args = ['task', 'add', "Проверить 'всё'", '--due', '2027-01-15'];
    let said = '';
    const slept = await waits(async () => {
      const { code, err } = await polis(args);
      expect(code).toBe(1);
      said = err;
    });
    expect(slept).toEqual([10_000, 10_000]);
    expect(asked).toHaveLength(3);
    const id = asked[0]?.input.taskId;
    expect(asked.map(({ input }) => input.taskId)).toEqual([id, id, id]);
    expect(said).toBe(
      `исход неизвестен, повтори так: polis task add 'Проверить '\\''всё'\\''' --due 2027-01-15 --id ${id} --project 'ann/дом'`,
    );

    // Та же строка: дело уже есть — успех, второго не завели.
    answer = refusal(409, 'TASK_ID_TAKEN');
    expect(await polis([...args, '--id', `${id}`])).toEqual({
      ...{ code: 0, err: '' },
      out: `заведена: ${`${id}`.slice(0, 8)}`,
    });
  });

  it('сервер молчит — ждёт десять секунд, не вечно', async () => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    const spy = spyOn(AbortSignal, 'timeout').mockImplementation(() =>
      timeout(50),
    );
    answer = () => new Promise(() => {});
    await waits(async () => {
      const { code, err } = await polis(['goal', 'start', '3f2a']);
      expect([code, err]).toEqual([
        1,
        `исход неизвестен, сначала посмотри: polis deeds 3f2a91c0 --project 'ann/дом'
не сделано — повтори так: polis goal start 3f2a --project 'ann/дом'`,
      ]);
    });
    expect(spy.mock.calls.flat().slice(-3)).toEqual([10_000, 10_000, 10_000]);
    spy.mockRestore();
  });

  it('«уже так» с первого раза — не успех: сделал это кто-то другой', async () => {
    answer = refusal(409, 'PROJECT_GOAL_WRONG_STATE', { step: 'started' });
    expect(await polis(['goal', 'start', '3f2a'])).toEqual({
      ...{ code: 1, out: '' },
      err: 'не начата: цель уже в работе',
    });
    expect(asked).toHaveLength(1);
  });
});

describe('чтение перед командой', () => {
  /** Первые `lost` запросов по каждому адресу теряются в сети. */
  const losing = async (lost: number, args: string[]) => {
    const real = globalThis.fetch;
    const tries: Record<string, number> = {};
    const lose = (...[url, init]: Parameters<typeof fetch>) => {
      const path = new URL(String(url)).pathname;
      tries[path] = (tries[path] ?? 0) + 1;
      if (tries[path] <= lost) throw new Error('потерян');
      return real(url, init);
    };
    const spy = spyOn(globalThis, 'fetch').mockImplementation(
      Object.assign(lose, { preconnect: real.preconnect }),
    );
    const sleep = spyOn(Bun, 'sleep').mockResolvedValue(undefined);
    const said = await polis(args);
    spy.mockRestore();
    sleep.mockRestore();
    return { ...said, tries };
  };

  it.each([
    [['projects']],
    [['deeds']],
    [['deeds', '3f2a']],
    [['goal', 'start', '3f2a']],
  ])('одна потеря на каждом чтении команду не роняет: %p', async (args) => {
    const whole = await losing(0, args);
    const { tries, ...said } = await losing(1, args);

    expect(whole.code).toBe(0);
    expect(tries['/projects']).toBe(2);
    expect(said).toMatchObject({ code: 0, out: whole.out, err: '' });
  });

  it('связи нет — две попытки и отказ', async () => {
    const { code, err, tries } = await losing(9, ['deeds']);

    expect([code, err]).toEqual([1, 'polis не ответил']);
    expect(tries).toEqual({ '/projects': 2 });
  });
});

describe('что уходит', () => {
  it('приёмка и возврат — слова и own', async () => {
    await polis(['goal', 'accept', '3f2a', '--words', 'Годится']);
    await polis(['goal', 'return', '3f2a', '--why=-нет примера']);
    const whose = { projectId: GOAL, basis: 'own' };
    expect(asked).toEqual([
      { path: '/deeds/goal/accept', input: { ...whose, words: 'Годится' } },
      {
        path: '/deeds/goal/return',
        input: { ...whose, words: '-нет примера' },
      },
    ]);
  });
});

describe('отказ словами', () => {
  it.each([
    [404, 'не начата: polis ответил 404'],
    [
      403,
      'не начата: этому ключу дела вести не дали: право даёт тот, кто держит сервис',
    ],
  ])('ответ без кода, %i', async (status, err) => {
    answer = () => new Response('', { status });
    expect((await polis(['goal', 'start', '3f2a'])).err).toBe(err);
  });

  it('незнакомый код — как есть; право — словами polis', async () => {
    answer = refusal(409, 'SOMETHING_NEW');
    const start = ['goal', 'start', '3f2a'];
    expect((await polis(start)).err).toBe(
      'не начата: polis ответил 409 SOMETHING_NEW',
    );
    answer = refusal(403, 'ACCESS_DENIED', { denyMessage: 'Это может Анна.' });
    expect((await polis(start)).err).toBe(
      'не начата: нет права: Это может Анна.',
    );
  });

  it('id подходит двум — просит длиннее и ничего не шлёт', async () => {
    goals = [goal(GOAL, 'Раз'), goal(TWIN, 'Два')];
    expect((await polis(['goal', 'start', '3f2a91c0'])).err).toBe(
      `3f2a91c0 подходит нескольким, назови длиннее: ${GOAL}, ${TWIN}`,
    );
    expect(asked).toEqual([]);
  });

  it('каталог ни за кем — просит --project', async () => {
    const { code, err } = await polis(['deeds'], '/other');
    expect([code, err]).toEqual([
      1,
      'каталог /other не записан за проектом: назови --project; есть: ann/дом',
    ]);
  });
});

describe('разбор', () => {
  it.each([
    [['goal', 'add', '--result', 'x'], 'нужно имя цели'],
    [['goal', 'add', 'Имя'], 'нужен --result'],
    [['goal', 'submit', '3f2a', '--ready', 'x'], 'нужен --where'],
    [['goal', 'accept', '3f2a'], 'нужен --words'],
    [['goal', 'return', '3f2a'], 'нужен --why'],
    [['goal', 'cancel', '3f2a'], 'нужен --why'],
    [['task', 'add'], 'нужен текст: что сделать'],
    [['task', 'done'], 'нужен id, как 3f2a91c0: его покажет polis deeds'],
    [
      ['task', 'done', 'Имя'],
      'нужен id, как 3f2a91c0: его покажет polis deeds',
    ],
    [['deeds', 'Имя'], 'нужен id, как 3f2a91c0: его покажет polis deeds'],
    [
      ['task', 'add', 'Шаг', '--why', 'x'],
      'не разобрал «--why»: такого ключа тут нет',
    ],
    [['task', 'add', 'Шаг', '--due'], 'у --due нет значения'],
    [
      ['task', 'add', 'Шаг', 'второй'],
      'не разобрал «второй»: слова — в кавычках',
    ],
    [['goal', 'win', '3f2a'], 'не разобрал команду'],
  ])('%j — причина и подсказка, ничего не ушло', async (args, why) => {
    const { code, err } = await polis(args);
    expect(code).toBe(1);
    expect(err).toStartWith(`${why}\n\npolis deeds, goal, task`);
    expect(asked).toEqual([]);
  });

  it.each([
    [['deeds', '--help']],
    [['goal']],
    [['task', 'help']],
    [['goal', 'add', '-h']],
  ])('%j — справка', async (args) => {
    const { code, out } = await polis(args);
    expect(code).toBe(0);
    expect(out).toStartWith('polis deeds, goal, task');
    expect(out).toContain('по слову человека о показанном результате');
  });
});
