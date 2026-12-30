import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
  spyOn,
} from 'bun:test';
import { App } from '@polis/assembly';
import { run } from '@polis/client';
import { UserCaller } from 'dmg-core';
import { Trace } from 'dmg-core/app';
import { expectOk, MemoryLogger, testUuid, useTempDir } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { IntakeKeys } from './intake-keys';
import { IntakeServer } from './intake-server';

// `polis deeds`, `goal` и `task` против настоящего приёма: пути, поля и отказы
// у клиента написаны руками, и сходятся ли они с приложением, видно только здесь.

const [ANNA, OLEG] = [testUuid('anna'), testUuid('oleg')];
/** Анна ведёт дела; у Олега ключ только для сессий. */
const KEYS = { anna: 'a'.repeat(43), oleg: 'b'.repeat(43) };
const NOW = Date.UTC(2026, 11, 30, 9);
const basis = 'так решили';

const data = useTempDir('client-deeds-data-');
const home = useTempDir('client-deeds-home-');
let app: App;
let intake: IntakeServer;
/** Проект, за которым каталог. */
let place: { readonly polisId: string; readonly goalId: string };

type Made = { readonly polisId: string; readonly projectId: string };
/** Команда человека помимо приёма: приложение или `cli`. */
const act = async <T = Made>(path: string, input: object, name = 'cli') => {
  const [module = '', uc = ''] = path.split('.');
  const trace = Trace.fromRequest({ channel: { name } }, () => {});
  const caller = new UserCaller({ uuid: ANNA });
  const res = await app.dispatchByName(module, { uc, input }, caller, trace);
  return expectOk(res) as T;
};
const register = async (name: string, extra: object = {}) =>
  (await act('polis.registerPolis', { name, leaderId: ANNA, basis, ...extra }))
    .polisId;
const create = async (polisId: string, name: string, extra: object = {}) => {
  const made = { polisId, name, result: 'Есть', managerId: ANNA, ...extra };
  return (await act('projects.createProject', made)).projectId;
};

beforeEach(async () => {
  const people = [
    person({ uuid: ANNA, name: 'Анна', telegramId: 1 }),
    person({ uuid: OLEG, name: 'Олег', telegramId: 2 }),
  ];
  app = new App(
    { mode: 'test', dataDir: data().path, users: { people } },
    { logger: new MemoryLogger(), clock: () => NOW },
  );
  const pairs = `${KEYS.anna}:${ANNA},${KEYS.oleg}:${OLEG}`;
  const keys = IntakeKeys.parse(pairs, KEYS.anna);
  intake = IntakeServer.start(app, { port: 0, keys }, new MemoryLogger());
  const polisId = await register('gis');
  await act('polis.addParticipant', { polisId, personId: OLEG });
  place = { polisId, goalId: await create(polisId, 'карты') };
});
afterEach(async () => {
  jest.restoreAllMocks();
  await intake.stop();
});

type Who = { readonly who?: keyof typeof KEYS; readonly project?: string };
/** Команда агента: код и всё напечатанное. */
async function polis(
  args: readonly string[],
  { who = 'anna', project = 'gis/карты' }: Who = {},
) {
  await Bun.write(
    home().file('.config/polis-client/config.json'),
    JSON.stringify({
      ...{ url: intake.url, key: KEYS[who] },
      projects: { '/w': project },
    }),
  );
  const out: string[] = [];
  const code = await run([...args], {
    ...{ home: home().path, cwd: '/w', now: () => NOW },
    log: (line) => out.push(line),
    fail: (line) => out.push(line),
    stdin: async () => '',
  });
  return [code, out.join('\n')] as const;
}
/** Удалось — и что напечатано. */
const done = async (args: readonly string[], who?: Who) => {
  const [code, said] = await polis(args, who);
  expect(said).not.toContain('не разобрал');
  expect([code, said]).toEqual([0, said]);
  return said;
};
const refused = async (args: readonly string[], who?: Who) => {
  const [code, said] = await polis(args, who);
  expect([code, said]).toEqual([1, said]);
  return said;
};
const add = async (args: readonly string[], who?: Who) =>
  /^заведена: ([0-9a-f]{8})$/.exec(await done(args, who))?.[1] ?? '';
const goal = (name: string, ...more: string[]) =>
  add(['goal', 'add', name, '--result', 'Работает', ...more]);
const sent = ['--ready', 'Готово', '--where', 'v0.27.0'];

/** Первая запись до сервиса не дошла: он перезапускался. */
function failFirst() {
  const real = globalThis.fetch;
  spyOn(Bun, 'sleep').mockResolvedValue(undefined);
  let isFailed = false;
  const failing = async (...args: Parameters<typeof fetch>) => {
    if (isFailed || !/\/deeds\/(goal|task)\//.test(String(args[0])))
      return real(...args);
    isFailed = true;
    return new Response('', { status: 503 });
  };
  spyOn(globalThis, 'fetch').mockImplementation(failing as typeof fetch);
}

/** Сервис дело сделал, а ответ до клиента не дошёл — один раз. */
function loseReply() {
  const real = globalThis.fetch;
  spyOn(Bun, 'sleep').mockResolvedValue(undefined);
  let isLost = false;
  const lossy = async (...args: Parameters<typeof fetch>) => {
    const res = await real(...args);
    if (isLost || !/\/deeds\/(goal|task)\//.test(String(args[0]))) return res;
    isLost = true;
    throw new Error('связь оборвалась');
  };
  spyOn(globalThis, 'fetch').mockImplementation(lossy as typeof fetch);
}

describe('дела проекта — от команды до записи', () => {
  it('завёл, начал, шаг, сдал; приняли по слову человека', async () => {
    const no = await goal(
      'Команда',
      '--check',
      'запустить',
      '--due',
      '2027-01-15',
    );
    expect(await done(['deeds'])).toBe(`gis/карты
${no}  цель    не начата  Команда · до 2027-01-15
закрыто: целей 0, задач 0`);

    expect(await done(['goal', 'start', no])).toBe(`начата: ${no}`);
    const step = await add(['task', 'add', 'Написать справку', '--in', no]);
    expect(await done(['deeds'])).toBe(`gis/карты
${no}  цель    в работе  Команда · до 2027-01-15
  ${step}  задача  ведёт агент  Написать справку
закрыто: целей 0, задач 0`);

    expect(await refused(['goal', 'submit', no, ...sent])).toBe(
      `не сдана: внутри открыто:
${step}  задача  Написать справку — закрой: polis task done ${step}`,
    );
    const words = ['--words', 'Справка есть'];
    expect(await done(['task', 'done', step, ...words])).toBe(
      `выполнена: ${step}`,
    );
    expect(await done(['goal', 'submit', no, ...sent])).toBe(
      `сдана: ${no}, примет Анна`,
    );
    expect(await done(['goal', 'return', no, '--why', 'Нет примера'])).toBe(
      `возвращена: ${no}`,
    );
    expect(await done(['deeds'])).toContain('вернули: Нет примера');
    await done(['goal', 'submit', no, ...sent]);
    const yes = ['--words', 'Посмотрел, годится'];
    expect(await done(['goal', 'accept', no, ...yes])).toBe(`принята: ${no}`);

    expect(await done(['deeds'])).toBe(`gis/карты
открытых дел нет
закрыто: целей 1, задач 1`);
    const whole = await done(['deeds', no]);
    expect(whole).toContain(`${no}  цель    выполнена  Команда · до 2027-01-15
  результат: Работает
  как проверить: запустить
  ведёт: Анна
  готово: Готово
  где посмотреть: v0.27.0`);
    expect(whole).toEndWith(`  ${step}  задача  выполнена  Написать справку`);
    expect(await done(['deeds', step])).toEndWith('  сделано: Справка есть');
  });

  it('изменил, отменил; срок двигают с причиной', async () => {
    const no = await goal('Команда', '--due', '2027-01-15');
    const later = ['goal', 'change', no, '--due', '2027-01-20'];
    expect(await refused(later)).toBe(
      'не изменена: срок сдвигают с причиной: добавь --why',
    );
    expect(await done([...later, '--why', 'ждём'])).toBe(`изменена: ${no}`);
    expect(await refused([...later, '--why', 'ждём'])).toBe(
      'не изменена: менять нечего, всё уже так',
    );
    const task = await add(['task', 'add', 'Шаг', '--due', '2027-01-15']);
    await done(['task', 'change', task, '--text', 'Другой шаг']);
    expect(await done(['deeds', task])).toContain('Другой шаг');
    await done(['task', 'cancel', task, '--why', 'не нужен']);
    expect(await done(['deeds', task])).toEndWith('  почему: не нужен');
    expect(await refused(['task', 'done', task])).toBe(
      'не выполнена: задача уже закрыта: отменена',
    );
    await done(['goal', 'cancel', no, '--why', 'не нужна']);
    expect(await refused(['goal', 'start', no])).toBe(
      'не начата: цель уже закрыта: отменена',
    );
  });

  it('цель в цели; id подходит не тому виду', async () => {
    const outer = await goal('Внешняя');
    const inner = await goal('Внутренняя', '--in', outer);
    const task = await add(['task', 'add', 'Шаг', '--in', inner]);
    const said = await done(['deeds']);
    expect(said).toContain(`\n  ${inner}  цель `);
    expect(said).toContain(`\n    ${task}  задача `);
    expect(await refused(['task', 'done', inner])).toBe(
      `${inner} — цель, а не задача: Внутренняя`,
    );
    expect(await refused(['goal', 'start', task])).toBe(
      `${task} — задача, а не цель: Шаг`,
    );
    expect(await refused(['goal', 'start', '00000000'])).toBe(
      'в проекте «gis/карты» нет дела 00000000: polis deeds',
    );
  });
});

describe('где стоит дело', () => {
  it('полис ведёт приложение, а в имени проекта пробел — всё то же', async () => {
    const owned = await register('u7', { ownerApp: 'u7-dev' });
    const input = { name: 'Разработка бота', result: 'Есть', managerId: ANNA };
    await act('projects.createProject', { polisId: owned, ...input }, 'u7-dev');
    const address = 'u7/Разработка бота';
    // Каталог — за другим проектом: назван словом.
    const more = ['--project', address];
    const no = await goal('Приём', ...more);
    expect(await done(['deeds', ...more])).toStartWith(`${address}\n${no}  `);
    expect(await done(['deeds'], { project: address })).toContain(no);
    await done(['goal', 'start', no, ...more]);
    await done(['goal', 'submit', no, ...sent, ...more]);
    const yes = ['goal', 'accept', no, '--words', 'Да', ...more];
    expect(await done(yes)).toBe(`принята: ${no}`);
  });

  it('задача человека: видно чья; свою отметил по его слову, чужую — нет', async () => {
    const [mine, his, both] = await Promise.all(
      [
        { assigneeId: ANNA },
        { assigneeId: OLEG },
        { personIds: [ANNA, OLEG] },
      ].map(async (people, at) => {
        const task = { taskId: testUuid(`task-${at}`), text: `Дело ${at}` };
        await act('projects.createTask', { ...task, ...place, ...people });
        return task.taskId;
      }),
    );
    const said = await done(['deeds']);
    for (const row of [
      'делает Анна  Дело 0',
      'делает Олег  Дело 1',
      'ждёт, кто возьмёт: Анна, Олег  Дело 2',
    ]) {
      expect(said).toContain(`  задача  ${row}`);
    }
    const mark = (id = '') => ['task', 'done', id];
    expect(await refused(mark(mine))).toBe(
      'задача человека: нужен --words — его слова',
    );
    const words = ['--words', 'Позвонил'];
    await done([...mark(mine), ...words]);
    expect(await done(['deeds', mine ?? ''])).toEndWith('  сделано: Позвонил');
    for (const id of [his, both]) {
      expect(await refused([...mark(id), ...words])).toBe(
        'не выполнена: это делает человек в своём приложении',
      );
    }
  });

  it('у проекта свой полис: видны верхние цели и задачи прямо в нём', async () => {
    const company = await register('школа');
    const place = { parentId: company, kind: 'project', name: 'поток' };
    const lead = { leaderId: ANNA, basis };
    const founded = await act('polis.foundPolis', { ...place, ...lead });
    const ownPolisId = founded.polisId;
    const plan = { polisId: company, name: 'поток', result: 'Есть' };
    await act('projects.createProject', { ...plan, ownPolisId });
    const top = (await create(ownPolisId, 'Уроки')).slice(0, 8);
    const at = { project: 'школа/поток' };

    const task = await add(['task', 'add', 'Шаг'], at);
    const inner = ['goal', 'add', 'Первый', '--result', 'Есть'];
    const no = await add([...inner, '--in', top], at);
    const said = await done(['deeds'], at);
    expect(said).toContain(`\n${task}  задача  ведёт агент  Шаг\n`);
    expect(said).toContain(`\n${top}  цель    открыта  Уроки\n  ${no}  цель `);
    expect(await refused(inner, at)).toStartWith(
      'не заведена: у проекта свой полис, цель прямо в нём заводит человек',
    );
    const yes = ['goal', 'cancel', top, '--why', 'не нужна'];
    expect(await refused(yes, at)).toBe(
      'не отменена: это делает человек в своём приложении',
    );
  });
});

describe('право ключа', () => {
  it('дела вести не дали — смотреть можно, менять нет', async () => {
    await goal('Команда');
    const oleg = { who: 'oleg' } as const;
    expect(await done(['deeds'], oleg)).toContain('Команда');
    expect(await refused(['task', 'add', 'Шаг'], oleg)).toBe(
      'не заведена: этому ключу дела вести не дали: право даёт тот, кто держит сервис',
    );
  });
});

describe('ответ потерян, команда повторила', () => {
  it.each([
    ['goal', ['goal', 'add', 'Команда', '--result', 'Есть']],
    ['task', ['task', 'add', 'Шаг']],
  ])('%s add — одно дело, успех', async (_, args) => {
    loseReply();
    const no = await add(args);
    jest.restoreAllMocks();
    const rows = (await done(['deeds'])).split('\n').slice(1, -1);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toStartWith(no);
  });

  it('начать, изменить, сдать, вернуть, принять и отменить — тоже успех', async () => {
    const no = await goal('Команда');
    const other = await goal('Другая');
    const task = await add(['task', 'add', 'Шаг']);
    const dropped = await add(['task', 'add', 'Лишний']);
    for (const args of [
      ['goal', 'start', no],
      ['goal', 'change', no, '--name', 'Команда polis'],
      ['goal', 'submit', no, ...sent],
      ['goal', 'return', no, '--why', 'Нет примера'],
      ['goal', 'submit', no, ...sent],
      ['goal', 'accept', no, '--words', 'Годится'],
      ['goal', 'cancel', other, '--why', 'не нужна'],
      ['task', 'change', task, '--text', 'Шаг второй'],
      ['task', 'done', task, '--words', 'Есть'],
      ['task', 'cancel', dropped, '--why', 'не нужен'],
    ]) {
      loseReply();
      await done(args);
      jest.restoreAllMocks();
    }
    expect(await done(['deeds'])).toEndWith('закрыто: целей 2, задач 2');
  });

  it('так было и до команды — не успех и на повторе: слова не записаны', async () => {
    const begun = await goal('Начатая');
    await done(['goal', 'start', begun]);
    const given = await goal('Сданная');
    await done(['goal', 'start', given]);
    await done(['goal', 'submit', given, ...sent]);
    const taken = await goal('Принятая');
    await done(['goal', 'start', taken]);
    await done(['goal', 'submit', taken, ...sent]);
    await done(['goal', 'accept', taken, '--words', 'Годится']);
    const gone = await goal('Отменённая');
    await done(['goal', 'cancel', gone, '--why', 'не нужна']);
    const did = await add(['task', 'add', 'Сделанный']);
    await done(['task', 'done', did, '--words', 'Есть']);
    const left = await add(['task', 'add', 'Лишний']);
    await done(['task', 'cancel', left, '--why', 'не нужен']);
    const step = await add(['task', 'add', 'Шаг', '--due', '2027-01-15']);

    const again = ['--ready', 'Новое', '--where', 'там'];
    for (const [args, why] of [
      [['goal', 'start', begun], 'не начата: цель уже в работе'],
      [
        ['goal', 'return', begun, '--why', 'Мало'],
        'не возвращена: цель уже в работе',
      ],
      [
        ['goal', 'change', begun, '--name', ' Начатая '],
        'не изменена: менять нечего, всё уже так',
      ],
      [
        ['goal', 'submit', given, ...again],
        'не сдана: цель сдана и ждёт приёмки',
      ],
      [
        ['goal', 'accept', taken, '--words', 'Да'],
        'не принята: цель уже закрыта: выполнена',
      ],
      [
        ['goal', 'cancel', gone, '--why', 'Другое'],
        'не отменена: цель уже закрыта: отменена',
      ],
      [
        ['task', 'done', did, '--words', 'Другое'],
        'не выполнена: задача уже закрыта: выполнена',
      ],
      [
        ['task', 'cancel', left, '--why', 'Другое'],
        'не отменена: задача уже закрыта: отменена',
      ],
      [
        ['task', 'change', step, '--text', 'Шаг', '--due', '2027-01-15'],
        'не изменена: менять нечего, всё уже так',
      ],
    ] as const) {
      failFirst();
      expect(await refused(args)).toBe(why);
      jest.restoreAllMocks();
    }
    expect(await done(['deeds', given])).toContain('готово: Готово');
    expect(await done(['deeds', begun])).not.toContain('вернули');
  });
});
