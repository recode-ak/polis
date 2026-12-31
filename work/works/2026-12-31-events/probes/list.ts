/**
 * Проба фазы 2: `listActivities` на 1000 мероприятий по 30 человек — сходятся
 * ли отборы и страницы с перебором, сколько ждать и сколько весит ответ; и
 * сколько весят большие при пределе ответа сервиса в 4 МиБ. Собранный сервис
 * во временном каталоге, без сети; записи размножены прямо в его базе. Меньше
 * минуты.
 *
 *   nice bun work/works/2026-12-31-events/probes/list.ts
 */
import { Database } from 'bun:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testUuid } from 'dmg-core/testing';
import {
  openedReview,
  school,
  serviceAt,
} from '../../../../scripts/service.fixture';

const [COUNT, PEOPLE] = [1000, 30];
/** Указатели схемы: меряем с ними и без них. */
const INDEXES = ['person_line', 'activity_opened'];
const pool = (name: string, count: number) =>
  Array.from({ length: count }, (_, at) => testUuid(`${name}-${at}`));
const pick = <T>(from: readonly T[], at: number) => from[at % from.length] as T;
const [persons, polises, goals] = [
  pool('person', 300),
  pool('polis', 10),
  pool('goal', 200),
];
const KINDS = ['review', 'pair', 'talk'];
const T0 = Date.UTC(2026, 11, 1);
const MINUTE = 60_000;

type Mark = { state: string; at: number; answer?: object };
type Person = { personId: string; marks: Mark[] };
type State = {
  uuid: string;
  polisId: string;
  kind: string;
  about: { kind: string; id: string };
  openedAt: number;
  openedBy?: string;
  people: Person[];
  closed?: { outcome: string; at: number };
};
type Page = {
  items: { activityId: string }[];
  total: number;
  next?: number;
};

const lastOf = ({ marks }: Person) => marks.at(-1)?.state ?? 'invited';
const PATHS = [
  [],
  ['taken'],
  ['taken', 'done'],
  ['declined'],
  ['taken', 'done', 'again'],
  ['taken', 'done', 'again', 'done'],
];
const marksOf = (path: readonly string[], from: number, isMax = false) =>
  path.map((state, no) => {
    const text = isMax ? 'я'.repeat(499) : 'Есть замечания';
    const answer = { code: `${no}${isMax ? text : 'fix'}`, label: text };
    const at = from + (no + 1) * MINUTE;
    return { state, at, ...(state === 'done' && { answer }) };
  });

const dir = mkdtempSync(join(tmpdir(), 'polis-list-'));
try {
  const act = serviceAt(dir);
  await openedReview(act);
  const db = new Database(join(dir, 'activities.db'));
  const row = db.query('SELECT * FROM activity').get() as { state: string };
  const sample = JSON.parse(row.state) as State;
  const [one] = sample.people as [Person];
  const columns = Object.keys(row);
  const put = db.query(
    `INSERT INTO activity (${columns}) VALUES (${columns.map(() => '?')})`,
  );
  const putPerson = db.query(
    'INSERT INTO person VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const save = db.transaction((states: readonly State[]) => {
    for (const state of states) {
      const { uuid, about, polisId, kind, openedAt, openedBy, closed } = state;
      const named: Record<string, unknown> = {
        ...{ ...row, uuid, about: about.id, polis: polisId, kind },
        ...{ opened: openedAt, opened_by: openedBy ?? null },
        ...{ closed: closed?.at ?? null, outcome: closed?.outcome ?? null },
        state: JSON.stringify(state),
      };
      put.run(...(columns.map((name) => named[name]) as string[]));
      for (const each of state.people) {
        const first = (said: string) =>
          each.marks.find((mark) => mark.state === said)?.at ?? null;
        putPerson.run(
          ...[uuid, each.personId, 'peer', 'прошёл шаг', lastOf(each)],
          ...[openedAt, first('taken'), first('done')],
        );
      }
    }
  });
  const stateAt = (at: number): State => {
    // По трое в один миг: порядок держит и второе условие.
    const openedAt = T0 + Math.floor(at / 3) * MINUTE;
    const people = Array.from({ length: PEOPLE }, (_, no) => ({
      ...{
        ...one,
        personId: pick(persons, at * 7 + no),
        invited: { at: openedAt },
      },
      marks: marksOf(pick(PATHS, at + no), openedAt),
    }));
    const closed = { outcome: 'done', at: openedAt + 60 * MINUTE };
    const { closed: _, ...rest } = sample;
    return {
      ...{ ...rest, uuid: testUuid(`a-${at}`), openedAt, people },
      ...{ polisId: pick(polises, at), kind: pick(KINDS, at) },
      about: { kind: 'project', id: pick(goals, at) },
      openedBy: pick(persons, at),
      ...(at % 4 !== 0 && { closed }),
    };
  };
  const states = Array.from({ length: COUNT }, (_, at) => stateAt(at));
  db.run('DELETE FROM activity');
  db.run('DELETE FROM person');
  save(states);
  const newest = states.toReversed();

  const list = async (input: object) =>
    (await act('activities.listActivities', input, school)) as Page;
  const [who] = persons as [string];
  const has = (state: State, ids: readonly string[], where?: string[]) =>
    state.people.some(
      (each) =>
        ids.includes(each.personId) && (!where || where.includes(lastOf(each))),
    );
  const [three, waits] = [
    [who, pick(persons, 50), pick(persons, 99)],
    ['invited', 'taken', 'again'],
  ];
  const late = T0 + 200 * MINUTE;
  const hundred = states.slice(0, 100).map(({ uuid }) => uuid);
  const CASES: [string, object, (state: State) => boolean][] = [
    ['без отбора', {}, () => true],
    ['100 id', { activityIds: hundred }, (s) => hundred.includes(s.uuid)],
    ['приложение', { app: 'open-school' }, () => true],
    [
      'полис',
      { polisIds: [polises[0]] },
      ({ polisId }) => polisId === polises[0],
    ],
    ['дело', { aboutIds: [goals[3]] }, ({ about }) => about.id === goals[3]],
    ['вид', { kinds: ['pair'] }, ({ kind }) => kind === 'pair'],
    ['человек', { personIds: [who] }, (s) => has(s, [who])],
    ['три человека', { personIds: three }, (s) => has(s, three)],
    ['состояние', { states: ['again'] }, (s) => has(s, persons, ['again'])],
    [
      'где человека ждут',
      { personIds: [who], states: waits, open: true },
      (s) => !s.closed && has(s, [who], waits),
    ],
    ['кто завёл', { openedBy: who }, ({ openedBy }) => openedBy === who],
    ['открытые', { open: true }, ({ closed }) => !closed],
    [
      'кончились позже',
      { closedAfter: late },
      ({ closed }) => closed !== undefined && closed.at > late,
    ],
  ];
  /** Медиана, мс. */
  const timed = async (input: object, times: number) => {
    const spent: number[] = [];
    for (let i = 0; i < times; i += 1) {
      const from = performance.now();
      await list(input);
      spent.push(performance.now() - from);
    }
    return spent.sort((a, b) => a - b)[times >> 1] as number;
  };
  const last = ['последняя страница', { offset: COUNT - 50 }] as const;
  const asked = [...CASES.map(([name, input]) => [name, input] as const), last];
  /** Поиск без разбора страницы: одно мероприятие вместо полусотни. */
  const searched = async () => {
    const all: number[] = [];
    for (const [, input] of asked) {
      all.push(await timed({ ...input, limit: 1 }, 61));
    }
    return all;
  };

  for (const [name, input, fits] of CASES) {
    const expected = newest.filter(fits).map(({ uuid }) => uuid);
    const got: string[] = [];
    let offset: number | undefined = 0;
    while (offset !== undefined) {
      const page: Page = await list({ ...input, limit: 50, offset });
      if (page.total !== expected.length) throw new Error(`${name}: счёт`);
      got.push(...page.items.map(({ activityId }) => activityId));
      offset = page.next;
    }
    if (got.join() !== expected.join()) throw new Error(`${name}: не сошлось`);
  }
  console.log('отборы и страницы сошлись с перебором');

  const indexed = await searched();
  for (const name of INDEXES) db.run(`DROP INDEX ${name}`);
  const plain = await searched();
  for (const [at, [name, input]] of asked.entries()) {
    const ms = await timed({ ...input, limit: 50 }, 15);
    const { items, total } = await list({ ...input, limit: 50 });
    const kb = Math.round(Buffer.byteLength(JSON.stringify(items)) / 1024);
    const [before, after] = [plain[at], indexed[at]].map((n) => n?.toFixed(1));
    console.log(
      `${name}: подходит ${total}; страница — ${items.length}, ${kb} КБ, ${ms.toFixed(0)} мс; поиск ${after} мс, без указателей ${before}`,
    );
  }

  /** Полсотни больших: одно, страница, сколько ждать. */
  const LONG = ['taken', 'done', 'again', 'done', 'again', 'done'];
  for (const [count, path, isMax] of [
    [500, [], false],
    [500, LONG, false],
    [500, ['taken', 'done'], true],
    [500, LONG, true],
  ] as const) {
    db.run('DELETE FROM activity');
    db.run('DELETE FROM person');
    const ids = pool('many', count);
    const long = 'я'.repeat(500);
    const as = isMax ? { as: { code: long, label: long } } : {};
    const people = ids.map((personId) => ({
      ...{ ...one, personId, ...as },
      marks: marksOf(path, T0, isMax),
    }));
    // Предельных — пять: полсотни не поместились бы и в память.
    const copies = isMax ? 5 : 50;
    save(
      Array.from({ length: copies }, (_, at) => ({ ...stateAt(at), people })),
    );
    const from = performance.now();
    const { items, next } = await list({ limit: 50 });
    const ms = Math.round(performance.now() - from);
    const whole = Buffer.byteLength(JSON.stringify(items));
    const each = Math.round(whole / items.length / 1024);
    const words = isMax ? 'подписи по пределу' : 'обычные подписи';
    console.log(
      `${count} человек, отметок ${path.length}, ${words}: одно ${each} КБ; страница — ${items.length}, ${(whole / 1024 ** 2).toFixed(1)} МиБ, next ${next}, ${ms} мс`,
    );
  }
  db.close();
} finally {
  rmSync(dir, { recursive: true });
}
