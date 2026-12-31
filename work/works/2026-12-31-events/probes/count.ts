/**
 * Проба фазы 3: `countActivities` на 1000 мероприятий по 30 человек — сходится
 * ли с перебором агрегатов и сколько ждать на сто человек; с указателем схемы
 * и с коротким. Собранный сервис во временном каталоге, без сети; записи
 * сделаны самим агрегатом и репозиторием. Меньше минуты.
 *
 *   nice bun work/works/2026-12-31-events/probes/count.ts
 */
import { Database } from 'bun:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type CountInput,
  countedByHand,
} from '../../../../backend/activities/src/activities.fixture';
import {
  CROWD_T0,
  crowded,
  MINUTE,
  persons,
  polises,
} from '../../../../backend/activities/src/crowd.fixture';
import {
  ActivitySqliteRepo,
  activitiesStore,
} from '../../../../backend/activities/src/index';
import { school, serviceAt } from '../../../../scripts/service.fixture';

const COUNT = 1000;

const dir = mkdtempSync(join(tmpdir(), 'polis-count-'));
try {
  const path = join(dir, 'activities.db');
  const store = activitiesStore({ path, clock: () => CROWD_T0 });
  const repo = new ActivitySqliteRepo(store);
  const all = Array.from({ length: COUNT }, (_, at) => crowded(at));
  for (let at = 0; at < COUNT; at += 100) {
    const part = all.slice(at, at + 100);
    await store.commit(
      part.map((each) => repo.writeOf(each)),
      [],
    );
  }
  const newest = all.toReversed().map((each) => each.details());
  const hundred = persons.slice(0, 100);
  const CASES: [string, CountInput][] = [
    ['100 человек', { personIds: hundred }],
    ['один', { personIds: persons.slice(0, 1) }],
    ['полис', { personIds: hundred, polisIds: polises.slice(0, 1) }],
    ['вид', { personIds: hundred, kinds: ['pair'] }],
    ['открытые', { personIds: hundred, open: true }],
    ['законченные', { personIds: hundred, open: false }],
    [
      'заведены позже',
      { personIds: hundred, openedAfter: CROWD_T0 + 900 * MINUTE },
    ],
    [
      'все условия',
      {
        ...{ personIds: hundred, polisIds: polises.slice(0, 5) },
        ...{ kinds: ['pair', 'talk'], open: false },
        openedAfter: CROWD_T0 + 300 * MINUTE,
      },
    ],
  ];
  const act = serviceAt(dir);
  const count = async (input: CountInput) => {
    const got = await act('activities.countActivities', input, school);
    return (got as { items: object[] }).items;
  };
  /** Медиана, мс. */
  const timed = async (input: CountInput) => {
    const spent: number[] = [];
    for (let i = 0; i < 41; i += 1) {
      const from = performance.now();
      await count(input);
      spent.push(performance.now() - from);
    }
    return (spent.sort((a, b) => a - b)[20] as number).toFixed(1);
  };
  for (const [name, input] of CASES) {
    const [got, expected] = [await count(input), countedByHand(newest, input)];
    if (!Bun.deepEquals(got, expected)) throw new Error(`${name}: не сошлось`);
    if (got.length === 0) throw new Error(`${name}: сверять нечего`);
  }
  console.log('счёт сошёлся с перебором агрегатов');

  const plain: string[] = [];
  for (const [, input] of CASES) plain.push(await timed(input));
  const db = new Database(path);
  db.run('DROP INDEX person_line');
  db.run('CREATE INDEX probe_short ON person (person, state)');
  for (const [at, [name, input]] of CASES.entries()) {
    const items = await count(input);
    const kb = Math.round(Buffer.byteLength(JSON.stringify(items)) / 1024);
    console.log(
      `${name}: строк ${items.length}, ${kb} КБ; ${plain[at]} мс, с коротким указателем ${await timed(input)}`,
    );
  }
  db.close();
} finally {
  rmSync(dir, { recursive: true });
}
