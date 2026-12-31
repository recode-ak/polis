import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  ActivitiesStand,
  ALIEN,
  ALONE,
  AUTHOR,
  as,
  behind,
  FINE,
  GOAL,
  GROUP,
  GUEST,
  type ListInput,
  MARK,
  MENTOR,
  type OpenInput,
  OWN,
  openInput,
  PEER,
  PROJECT,
  SCHOOL,
  T0,
  T1,
  T2,
  TASK,
  taken,
  VERA,
} from '../../activities.fixture';

const [FIRST, PAIR, TALK] = [
  testUuid('first'),
  testUuid('pair'),
  testUuid('talk'),
];
const NAMES = new Map([
  [FIRST, 'первое'],
  [PAIR, 'пара'],
  [TALK, 'разговор'],
]);

let stand: ActivitiesStand;
beforeEach(() => {
  stand = new ActivitiesStand();
});

const open = async (
  said: Partial<OpenInput>,
  by = behind(AUTHOR),
  app = SCHOOL,
) => expectOk(await stand.open({ ...openInput, ...said }, by, app));
const list = async (input: ListInput = {}) => expectOk(await stand.list(input));
const idsIn = async (input: ListInput = {}) =>
  (await list(input)).items.map(({ activityId }) => activityId);

/** Все страницы по `next`. */
async function pages(input: ListInput): Promise<string[][]> {
  const all: string[][] = [];
  let offset: number | undefined = 0;
  while (offset !== undefined) {
    const page: Awaited<ReturnType<typeof list>> = await list({
      ...{ ...input, offset },
    });
    all.push(page.items.map(({ activityId }) => activityId));
    offset = page.next;
  }
  return all;
}

/**
 * Первое — ревью цели: Вера взяла, Марка зовут. Пара — у проекта со своим
 * полисом, завёл Марк из другого приложения. Разговор — у задачи, завело само
 * приложение; незваный сделал, кончилось в `T2`.
 */
async function three(): Promise<void> {
  await open({ activityId: FIRST });
  expectOk(await stand.mark({ ...taken, activityId: FIRST }));
  stand.ctx.setNow(T1);
  stand.owners.set(OWN, 'u7-dev');
  const pair = { activityId: PAIR, kind: 'pair' };
  await open(
    {
      ...{ ...pair, about: { kind: 'project', id: PROJECT } },
      people: [{ personId: MARK, as: MENTOR }],
    },
    behind(MARK),
    'u7-dev',
  );
  stand.ctx.setNow(T2);
  const talk = { activityId: TALK, kind: 'talk', people: [] };
  await open({ ...talk, about: { kind: 'task', id: TASK } }, ALONE);
  const said = { activityId: TALK, personId: ALIEN, as: PEER };
  expectOk(await stand.mark({ ...said, state: 'done', answer: FINE }));
  expectOk(await stand.close({ activityId: TALK }));
}

describe('ListActivitiesUc: отборы', () => {
  beforeEach(three);

  it.each<[string, ListInput, string[]]>([
    ['ничего не названо', {}, ['разговор', 'пара', 'первое']],
    ['по id', { activityIds: [FIRST, TALK] }, ['разговор', 'первое']],
    ['приложение', { app: SCHOOL }, ['разговор', 'первое']],
    ['чужое приложение', { app: 'u7-dev' }, ['пара']],
    ['полис', { polisIds: [GROUP] }, ['разговор', 'первое']],
    ['два полиса', { polisIds: [OWN, GROUP] }, ['разговор', 'пара', 'первое']],
    ['цель', { aboutIds: [GOAL] }, ['первое']],
    ['проект и задача', { aboutIds: [PROJECT, TASK] }, ['разговор', 'пара']],
    ['вид', { kinds: ['pair', 'talk'] }, ['разговор', 'пара']],
    ['человек', { personIds: [MARK] }, ['пара', 'первое']],
    ['пришёл сам', { personIds: [ALIEN] }, ['разговор']],
    ['любой из людей', { personIds: [ALIEN, VERA] }, ['разговор', 'первое']],
    ['чьё-то состояние', { states: ['invited'] }, ['пара', 'первое']],
    ['два состояния', { states: ['done', 'taken'] }, ['разговор', 'первое']],
    [
      'состояние — того же человека',
      { personIds: [MARK], states: ['taken'] },
      [],
    ],
    [
      'человек и его состояние',
      { personIds: [VERA], states: ['taken', 'again'] },
      ['первое'],
    ],
    ['никто так не отмечен', { states: ['absent'] }, []],
    ['кто завёл', { openedBy: MARK }, ['пара']],
    ['открытые', { open: true }, ['пара', 'первое']],
    ['законченные', { open: false }, ['разговор']],
    ['кончились позже', { closedAfter: T1 }, ['разговор']],
    ['кончились ровно в этот миг', { closedAfter: T2 }, []],
    ['позже, но открыто', { closedAfter: T0, open: true }, []],
    ['условия вместе', { app: SCHOOL, kinds: ['pair'] }, []],
    [
      'все условия сразу',
      {
        ...{ activityIds: [FIRST], app: SCHOOL, polisIds: [GROUP] },
        ...{ aboutIds: [GOAL], kinds: ['review'], personIds: [VERA] },
        ...{ states: ['taken'], openedBy: AUTHOR, open: true },
      },
      ['первое'],
    ],
  ])('%s', async (_name, input, expected) => {
    const { items, total } = await list(input);
    const names = items.map(({ activityId }) => NAMES.get(activityId));
    expect(names).toEqual(expected);
    expect(total).toBe(expected.length);
  });

  it('«меня не было» — тоже состояние: по нему находят, а среди «сделал» его нет', async () => {
    const mark = { activityId: FIRST, personId: VERA, state: 'done' as const };
    expectOk(await stand.mark(mark));
    expectOk(await stand.sayAbsent(as(VERA), SCHOOL, { activityId: FIRST }));
    const vera = { personIds: [VERA] };
    expect(await idsIn({ ...vera, states: ['absent'] })).toEqual([FIRST]);
    expect(await idsIn({ ...vera, states: ['done', 'taken'] })).toEqual([]);
  });

  it.each([
    'activityIds',
    'polisIds',
    'aboutIds',
    'kinds',
    'personIds',
    'states',
  ])('пустой %s не подходит никому', async (field) => {
    expect(await list({ [field]: [] })).toEqual({ items: [], total: 0 });
  });

  it('каждое — целиком, как в getActivity; гостю и людям одно и то же', async () => {
    expectOk(await stand.edit({ activityId: FIRST, title: 'Иначе' }));
    const { items } = await list();
    expect(items).toHaveLength(3);
    for (const each of items) {
      const whole = expectOk(await stand.get(GUEST, each.activityId));
      expect(each).toEqual(whole as never);
    }
    for (const caller of [as(VERA), as(ALIEN), ALONE]) {
      expect(expectOk(await stand.list({}, caller)).items).toEqual(items);
    }
  });
});

describe('ListActivitiesUc: вход', () => {
  const hundred = Array.from({ length: 100 }, (_, at) => testUuid(`x-${at}`));
  const states = Array.from({ length: 100 }, () => 'done' as const);

  it('сто значений в каждом списке — можно', async () => {
    const ids = { activityIds: hundred, polisIds: hundred, aboutIds: hundred };
    const more = { kinds: hundred, personIds: hundred, states };
    expect(await list({ ...ids, ...more, limit: 50 })).toEqual({
      ...{ items: [], total: 0 },
    });
  });

  it.each<[string, object]>([
    ['101 id', { activityIds: [...hundred, FIRST] }],
    ['101 полис', { polisIds: [...hundred, FIRST] }],
    ['101 дело', { aboutIds: [...hundred, FIRST] }],
    ['101 вид', { kinds: [...hundred, FIRST] }],
    ['101 человек', { personIds: [...hundred, FIRST] }],
    ['101 состояние', { states: [...states, 'done'] }],
    ['limit 0', { limit: 0 }],
    ['limit 51', { limit: 51 }],
    ['offset −1', { offset: -1 }],
    ['чужое состояние', { states: ['gone'] }],
    ['незнакомое поле', { personId: VERA }],
  ])('%s — INPUT_VALIDATION', async (_name, input) => {
    expectErr(await stand.list(input as never), 'INPUT_VALIDATION');
  });
});

describe('ListActivitiesUc: страницы', () => {
  /** Мероприятия по одному в минуту, по порядку заведения. */
  const opened = async (count: number, said: Partial<OpenInput> = {}) => {
    const ids = Array.from({ length: count }, (_, at) => testUuid(`n-${at}`));
    for (const [at, activityId] of ids.entries()) {
      stand.ctx.setNow(T0 + at * 60_000);
      await open({ ...said, activityId });
    }
    return ids;
  };

  it('без limit — двадцать; страницы вместе — весь список, новые сверху', async () => {
    const newest = (await opened(23)).reverse();
    const { items, total, next } = await list();
    expect([items.length, total, next]).toEqual([20, 23, 20]);
    const got = await pages({ limit: 5 });
    expect(got.map(({ length }) => length)).toEqual([5, 5, 5, 5, 3]);
    expect(got.flat()).toEqual(newest);
    expect(await list({ offset: 23 })).toEqual({ items: [], total: 23 });
  });

  it('в один миг — заведённое позже выше', async () => {
    for (const activityId of [FIRST, PAIR, TALK]) await open({ activityId });
    expect(await idsIn()).toEqual([TALK, PAIR, FIRST]);
  });

  it('страница обрывается на мегабайте раньше limit; по next собрано всё без повторов', async () => {
    const wide = { code: 'я'.repeat(500), label: 'я'.repeat(500) };
    const people = Array.from({ length: 100 }, (_, at) => ({
      ...{ personId: testUuid(`p-${at}`), as: wide },
    }));
    const newest = (await opened(8, { people })).reverse();
    const got = await pages({ limit: 50 });
    expect(got.length).toBeGreaterThan(1);
    expect(got[0]?.length).toBeLessThan(8);
    expect(got.flat()).toEqual(newest);
    const { items, total } = await list({ limit: 50 });
    expect(total).toBe(8);
    const size = Buffer.byteLength(JSON.stringify(items));
    expect(size).toBeLessThan(1.01 * 1024 * 1024);
  });

  it('между страницами завели новое — строка повторится, но не потеряется ни одна', async () => {
    const newest = (await opened(4)).reverse();
    const first = await list({ limit: 2 });
    stand.ctx.setNow(T0 + 600_000);
    await open({ activityId: FIRST });
    const second = await list({ limit: 2, offset: first.next });
    const third = await list({ limit: 2, offset: second.next });
    const got = [first, second, third].flatMap(({ items }) =>
      items.map(({ activityId }) => activityId),
    );
    const [a, b, c, d] = newest;
    expect(got).toEqual([a, b, b, c, d] as string[]);
  });

  it('между страницами закончили прочитанное — с open одна пропустится, повторный отбор её отдаёт', async () => {
    const [a, b, c, d] = (await opened(4)).reverse();
    const first = await list({ open: true, limit: 2 });
    expectOk(await stand.close({ activityId: a }));
    const second = await list({ open: true, limit: 2, offset: first.next });
    expect(second.items.map(({ activityId }) => activityId)).toEqual([
      d,
    ] as string[]);
    expect(await idsIn({ open: true })).toEqual([b, c, d] as string[]);
  });
});
