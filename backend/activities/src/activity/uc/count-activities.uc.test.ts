import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  ActivitiesStand,
  ALIEN,
  ALONE,
  AUTHOR,
  as,
  behind,
  type CountInput,
  countedByHand,
  FINE,
  FIX,
  GOAL,
  GROUP,
  GUEST,
  MARK,
  type MarkInput,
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
  VERA,
} from '../../activities.fixture';

let stand: ActivitiesStand;
beforeEach(() => {
  stand = new ActivitiesStand();
});

let opened = 0;
const invited = [{ personId: VERA, as: PEER }];
/** Новое мероприятие, куда зовут Веру; `said` — чем отличается. */
const open = async (said: Partial<OpenInput> = {}) => {
  const activityId = testUuid(`n-${opened++}`);
  const input = { ...openInput, people: invited, ...said, activityId };
  expectOk(await stand.open(input));
  return activityId;
};
type Said = Omit<MarkInput, 'activityId' | 'personId'>;
/** Отметка о Вере; `by` нет — приложение. */
const mark = async (
  activityId: string,
  state: Said['state'],
  more: Partial<MarkInput> = {},
  by?: string,
) => {
  const input = { activityId, personId: VERA, state, ...more };
  const res = await stand.mark(input, by ? behind(by) : ALONE);
  expect(expectOk(res).changed).toBe(true);
};
const count = async (more: Partial<CountInput> = {}) =>
  expectOk(await stand.count({ personIds: [VERA], ...more })).items;

const NONE = { invited: 0, taken: 0, done: 0, uninvited: 0 };
const line = (said: object) => ({
  ...{ personId: VERA, kind: 'review', as: PEER },
  ...{ ...NONE, ...said },
});

describe('CountActivitiesUc: что считается', () => {
  it.each<[string, (id: string) => Promise<void>, object]>([
    ['только звали', async () => {}, { invited: 1 }],
    ['взял', (id) => mark(id, 'taken'), { invited: 1, taken: 1 }],
    [
      'взял и отказался',
      async (id) => {
        await mark(id, 'taken');
        await mark(id, 'declined');
      },
      { invited: 1, taken: 1 },
    ],
    ['отказался сразу', (id) => mark(id, 'declined'), { invited: 1 }],
    [
      'сделал, не взяв',
      (id) => mark(id, 'done'),
      { invited: 1, taken: 1, done: 1 },
    ],
    [
      'сделал дважды',
      async (id) => {
        await mark(id, 'done', { answer: FIX });
        await mark(id, 'done', { answer: FINE });
      },
      { invited: 1, taken: 1, done: 1 },
    ],
    [
      'сделал, просят снова',
      async (id) => {
        await mark(id, 'done');
        await mark(id, 'again');
      },
      { invited: 1, taken: 1, done: 1 },
    ],
    [
      'сделал, просили снова, отказался',
      async (id) => {
        await mark(id, 'done');
        await mark(id, 'again');
        await mark(id, 'declined');
      },
      { invited: 1, taken: 1, done: 1 },
    ],
    [
      'сказал «меня не было», а потом сам отметил «сделал»',
      async (id) => {
        await mark(id, 'done');
        expectOk(await stand.sayAbsent(as(VERA), SCHOOL, { activityId: id }));
        await mark(id, 'done', {}, VERA);
      },
      { invited: 1, taken: 1, done: 1 },
    ],
    [
      'не состоялось',
      async (id) => {
        await mark(id, 'taken');
        expectOk(await stand.close({ activityId: id, outcome: 'failed' }));
      },
      { invited: 1, taken: 1 },
    ],
  ])('звали: %s', async (_name, act, expected) => {
    await act(await open());
    expect(await count()).toEqual([line(expected)]);
  });

  it('незваный: сделал — uninvited, и когда потом «позвали»; только взял — строки нет', async () => {
    const id = await open({ people: [] });
    await mark(id, 'taken', { as: PEER });
    expect(await count()).toEqual([]);
    await mark(id, 'done');
    expect(await count()).toEqual([line({ uninvited: 1 })]);
    const res = await stand.invite(invited, ALONE, SCHOOL, { activityId: id });
    expect(expectOk(res)).toEqual({ invited: [] });
    expect(await count()).toEqual([line({ uninvited: 1 })]);
  });

  it('«меня не было» — ни сделанного, ни приглашения: ни званому, ни незваному', async () => {
    for (const people of [invited, []]) {
      const activityId = await open({ people });
      await mark(activityId, 'done', { as: PEER });
      expect(await count()).toHaveLength(1);
      expectOk(await stand.sayAbsent(as(VERA), SCHOOL, { activityId }));
      expect(await count()).toEqual([]);
    }
    await open();
    expect(await count()).toEqual([line({ invited: 1 })]);
  });

  it('отменённое не считается, и сделанное в нём; соседнее — да', async () => {
    const activityId = await open();
    await mark(activityId, 'done');
    await open();
    expectOk(await stand.close({ activityId, outcome: 'cancelled' }));
    expect(await count()).toEqual([line({ invited: 1 })]);
  });

  it('полис закрыт и у другого — считается; соседей не спрашивают', async () => {
    await mark(await open(), 'done');
    stand.closedPolises.add(GROUP);
    stand.owners.set(GROUP, 'u7-dev');
    const asked = stand.asked;
    expect(await count()).toEqual([line({ invited: 1, taken: 1, done: 1 })]);
    expect(stand.asked).toBe(asked);
  });
});

describe('CountActivitiesUc: строки', () => {
  it('на человека, вид и роль — своя; по человеку, виду и коду роли', async () => {
    const people = [
      { personId: VERA, as: PEER },
      { personId: MARK, as: MENTOR },
    ];
    await open({ people });
    await open({ people, kind: 'pair' });
    await open({ people: [{ personId: VERA, as: MENTOR }] });
    await open({ people });
    const own = (personId: string) => [
      { personId, kind: 'pair', role: personId === VERA ? PEER : MENTOR, n: 1 },
      ...(personId === VERA
        ? [{ personId, kind: 'review', role: MENTOR, n: 1 }]
        : []),
      {
        ...{ personId, kind: 'review', n: 2 },
        role: personId === VERA ? PEER : MENTOR,
      },
    ];
    const expected = [VERA, MARK]
      .sort()
      .flatMap(own)
      .map(({ n, role, ...said }) => ({
        ...line({ invited: n }),
        ...said,
        as: role,
      }));
    for (const personIds of [
      [VERA, MARK],
      [MARK, VERA, VERA, ALIEN],
    ]) {
      expect(await count({ personIds })).toEqual(expected as never);
    }
  });

  it('подпись роли — из мероприятия, заведённого последним, а не записанного', async () => {
    const roles = ['старая', 'средняя', 'новая'].map((label) => ({
      ...{ ...PEER, label },
    }));
    const ids: string[] = [];
    for (const role of roles) {
      ids.push(await open({ people: [{ personId: VERA, as: role }] }));
    }
    for (const id of [ids[2], ids[0], ids[1]]) await mark(id ?? '', 'taken');
    expect(await count()).toEqual([
      line({ invited: 3, taken: 3, as: roles[2] }),
    ]);
  });

  it('людей без мероприятий нет, и строк тоже; базы ещё нет — пусто', async () => {
    expect(await count()).toEqual([]);
    await open();
    expect(await count({ personIds: [ALIEN] })).toEqual([]);
    // Кто завёл, сам не в счёте.
    expect(await count({ personIds: [AUTHOR] })).toEqual([]);
  });

  it('гостю, людям и приложению — одно и то же', async () => {
    await open();
    const input = { personIds: [VERA] };
    for (const caller of [GUEST, as(VERA), as(ALIEN), ALONE]) {
      expect(expectOk(await stand.count(input, caller)).items).toEqual([
        line({ invited: 1 }),
      ]);
    }
  });
});

describe('CountActivitiesUc: отборы', () => {
  /** Ревью цели — `T0`; пара у проекта со своим полисом — `T1`, кончена; разговор у задачи — `T2`. */
  beforeEach(async () => {
    await open();
    stand.ctx.setNow(T1);
    const about = { kind: 'project' as const, id: PROJECT };
    const activityId = await open({ kind: 'pair', about });
    expectOk(await stand.close({ activityId, outcome: 'failed' }));
    stand.ctx.setNow(T2);
    await open({ kind: 'talk', about: { kind: 'task', id: TASK } });
  });

  it.each<[string, Partial<CountInput>, string[]]>([
    ['ничего не названо', {}, ['pair', 'review', 'talk']],
    ['полис', { polisIds: [GROUP] }, ['review', 'talk']],
    ['два полиса', { polisIds: [GROUP, OWN] }, ['pair', 'review', 'talk']],
    ['чужой полис', { polisIds: [GOAL] }, []],
    ['вид', { kinds: ['pair'] }, ['pair']],
    ['два вида', { kinds: ['talk', 'pair'] }, ['pair', 'talk']],
    ['открытые', { open: true }, ['review', 'talk']],
    ['законченные', { open: false }, ['pair']],
    ['заведены позже', { openedAfter: T0 }, ['pair', 'talk']],
    ['заведены ровно в этот миг', { openedAfter: T2 }, []],
    [
      'все условия сразу',
      { polisIds: [GROUP], kinds: ['talk'], open: true, openedAfter: T1 },
      ['talk'],
    ],
    ['условия вместе', { polisIds: [GROUP], kinds: ['pair'] }, []],
    ['пустой personIds', { personIds: [] }, []],
    ['пустой polisIds', { polisIds: [] }, []],
    ['пустой kinds', { kinds: [] }, []],
  ])('%s', async (_name, input, kinds) => {
    const items = await count(input);
    expect(items).toEqual(
      kinds.map((kind) => line({ kind, invited: 1 })) as never,
    );
  });
});

describe('CountActivitiesUc: вход', () => {
  const hundred = Array.from({ length: 100 }, (_, at) => testUuid(`x-${at}`));

  it('сто значений в каждом списке — можно', async () => {
    await open();
    const personIds = [...hundred.slice(1), VERA];
    const polisIds = [...hundred.slice(1), GROUP];
    const kinds = [...hundred.slice(1), 'review'];
    expect(await count({ personIds, polisIds, kinds })).toEqual([
      line({ invited: 1 }),
    ]);
  });

  it.each<[string, object]>([
    ['101 человек', { personIds: [...hundred, VERA] }],
    ['101 полис', { polisIds: [...hundred, GROUP] }],
    ['101 вид', { kinds: [...hundred, 'review'] }],
    ['personIds не назван', { personIds: undefined }],
    ['человек — не id', { personIds: ['vera'] }],
    ['openedAfter — не время', { openedAfter: 'вчера' }],
    ['незнакомое поле', { personId: VERA }],
  ])('%s — INPUT_VALIDATION', async (_name, input) => {
    const res = await stand.count({ personIds: [VERA], ...input } as never);
    expectErr(res, 'INPUT_VALIDATION');
  });
});

/** Числа от 0 до 1, каждый раз те же. */
function dice(seed: number) {
  let now = seed;
  return (sides: number) => {
    now = (now * 48_271) % 2_147_483_647;
    return now % sides;
  };
}

it('сходится с перебором мероприятий при любых отметках', async () => {
  const roll = dice(20_270_111);
  const pick = <T>(all: readonly T[]) => all[roll(all.length)] as T;
  const crowd = Array.from({ length: 12 }, (_, at) => testUuid(`p-${at}`));
  const roles = [PEER, MENTOR, { ...PEER, label: 'иначе' }];
  const states = ['taken', 'done', 'again', 'declined'] as const;
  const abouts = [GOAL, PROJECT];
  for (let at = 0; at < 60; at++) {
    stand.ctx.setNow(T0 + at * 1000);
    const activityId = testUuid(`r-${at}`);
    const people = crowd
      .filter(() => roll(2) === 0)
      .map((personId) => ({ personId, as: pick(roles) }));
    const about = { kind: 'project' as const, id: pick(abouts) };
    const kind = pick(['review', 'pair']);
    const input = { ...openInput, activityId, about, kind, people };
    expectOk(await stand.open(input));
    for (let step = 0; step < 25; step++) {
      const personId = pick(crowd);
      const by = pick([ALONE, behind(personId), behind(AUTHOR)]);
      if (roll(4) === 0) {
        // Отказ — тоже исход: отмечать было нечего.
        await stand.sayAbsent(as(personId), SCHOOL, { activityId });
        continue;
      }
      const state = pick(states);
      const answer = state === 'done' && pick([undefined, FIX, FINE]);
      const said = { activityId, personId, state, as: pick(roles) };
      expectOk(await stand.mark({ ...said, ...(answer && { answer }) }, by));
    }
    const outcome = pick(['done', 'failed', 'cancelled', undefined] as const);
    if (outcome) expectOk(await stand.close({ activityId, outcome }));
  }
  const pages = [0, 50].map((offset) => stand.list({ offset, limit: 50 }));
  const all = (await Promise.all(pages)).flatMap(
    (page) => expectOk(page).items,
  );
  expect(all).toHaveLength(60);
  const inputs: CountInput[] = [
    { personIds: crowd },
    { personIds: crowd.slice(0, 3), polisIds: [GROUP] },
    { personIds: crowd, kinds: ['pair'], open: false },
    { personIds: crowd, open: true, openedAfter: T0 + 20_000 },
  ];
  for (const input of inputs) {
    const { items } = expectOk(await stand.count(input));
    expect(items.length).toBeGreaterThan(3);
    expect(items).toEqual(countedByHand(all, input) as never);
  }
});
