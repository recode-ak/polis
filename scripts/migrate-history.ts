/**
 * Разовый перенос: история из компаний и проектов — в `events.json`. Каждая
 * прежняя запись повторяется действием нового агрегата с её автором и мигом,
 * поэтому состояние и события сходятся сами. Сервис на это время стоит. Удалить
 * после выпуска вместе с `migrate-history-check.ts` и `migrate-history.ts` в
 * `backend/polis` и `backend/projects`.
 *
 *   bun scripts/migrate-history.ts <каталог данных> <куда отложить прежние файлы>
 *
 * Сначала всё повторяется в памяти и пишется рядом, в `<куда отложить>.tmp`:
 * разошлось или отказало — данные прежние. Отложенный каталог появляется
 * целиком и до первой подмены: есть он — перенос начат, дальше только путь
 * назад. Имён и слов в выводе нет.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { join } from 'node:path';
import { EventFile } from '@polis/be-app';
import { PolisJsonRepo } from '@polis/be-polis';
import { ProjectJsonRepo } from '@polis/be-projects';
import { JsonFile } from 'dmg-core/app';
import {
  replayPolis,
  type StoredPolis,
  steady,
} from '../backend/polis/src/migrate-history';
import {
  replayProject,
  type StoredProject,
} from '../backend/projects/src/migrate-history';

const POLIS = 'polis.polis.json';
const PROJECTS = 'projects.project.json';

/** Прежняя запись и событие, которое её повторило. */
type Said = { readonly no: number; readonly kind: string; readonly at: number };
type Repeated = { readonly name: string; readonly payload: { at: number } };

const [dataDir = '', aside = ''] = process.argv.slice(2);
if (!dataDir || !aside) fail('нужны каталог данных и куда отложить прежнее');
if (existsSync(aside)) {
  console.error(`❌ ${aside} уже есть: перенос уже начинали — путь назад`);
  process.exit(1);
}
const EVENTS = 'events.json';
if (existsSync(join(dataDir, EVENTS))) fail(`${dataDir}/${EVENTS} уже есть`);

function fail(reason: string): never {
  console.error(`❌ ${reason}. Ничего не записано`);
  process.exit(1);
}

/** Прежний файл, повторённый в памяти; первый сбой останавливает всё. */
async function replayed<
  S extends { readonly uuid: string; readonly records: readonly Said[] },
  R extends { readonly said: readonly Said[]; readonly events: Repeated[] },
>(name: string, replay: (row: S) => R): Promise<R[]> {
  const rows = (await new JsonFile(join(dataDir, name)).read()) ?? [];
  return (rows as S[]).map((row) => {
    if (!Array.isArray(row.records)) {
      fail(`${name}: записей внутри нет — файл уже перенесён`);
    }
    try {
      const done = replay(row);
      check(done);
      return done;
    } catch (error) {
      return fail(`${row.uuid}: ${(error as Error).message}`);
    }
  });
}

/** Событие каждой записи — та же запись, сверх неё только `was`. */
function check({
  said,
  events,
}: {
  said: readonly Said[];
  events: Repeated[];
}) {
  said.forEach((record, i) => {
    const { was: _, ...fields } = (events[i]?.payload ?? {}) as {
      was?: object;
    };
    const kind = events[i]?.name.split('.').at(-1);
    if (Bun.deepEquals({ kind, ...fields }, record)) return;
    throw new Error(`запись ${record.no}, ${record.kind}: событие разошлось`);
  });
}

/** События объекта — как их кладёт в файл сервис, и по какому дню встать. */
function envelopes<E extends Repeated>(aggregateId: string, events: E[]) {
  const days = steady(events.map(({ payload }) => payload.at));
  return events.map((event, i) => {
    const eventId = crypto.randomUUID();
    return { ...event, aggregateId, eventId, sortAt: days[i] ?? 0 };
  });
}

/**
 * Последний ход теперь — самый поздний день, а не день последней записи: где
 * часы шли назад, сверка ответов может разойтись именно в нём.
 */
function nameBackwardDays(uuid: string, records: readonly Said[]): void {
  records.forEach(({ no, at }, i) => {
    const previous = records[i - 1];
    if (!previous || at >= previous.at) return;
    console.log(`⚠️  ${uuid}, запись ${no}: день раньше, чем у ${previous.no}`);
  });
}

const polises = await replayed<StoredPolis, ReturnType<typeof replayPolis>>(
  POLIS,
  replayPolis,
);
const projects = await replayed<
  StoredProject,
  ReturnType<typeof replayProject>
>(PROJECTS, replayProject);
for (const { ar, said, events } of projects) {
  if (events.length !== said.length) fail(`${ar.uuid}: событий не столько`);
  nameBackwardDays(ar.uuid, said);
}
const events = [...polises, ...projects]
  .flatMap(({ ar, events }) => envelopes<Repeated>(ar.uuid, events))
  .sort((a, b) => a.sortAt - b.sortAt);

if (polises.length === 0) fail(`${dataDir}: компаний нет`);

const draft = `${aside}.tmp`;
rmSync(draft, { recursive: true, force: true });
const [before, after] = [join(draft, 'before'), join(draft, 'after')];
mkdirSync(before, { recursive: true });
for (const name of [POLIS, PROJECTS]) {
  const file = join(dataDir, name);
  if (existsSync(file)) copyFileSync(file, join(before, name));
}
const polisRepo = new PolisJsonRepo(join(after, POLIS));
for (const { ar } of polises) await polisRepo.save(ar);
const projectRepo = new ProjectJsonRepo(join(after, PROJECTS));
for (const { ar } of projects) await projectRepo.save(ar);
await new EventFile(join(after, EVENTS)).put(events);

renameSync(before, aside);
for (const name of [POLIS, PROJECTS, EVENTS]) {
  const file = join(after, name);
  if (existsSync(file)) renameSync(file, join(dataDir, name));
}
rmSync(draft, { recursive: true });

const corrections = polises.reduce((sum, one) => sum + one.corrections, 0);
console.log(
  `✅ Перенесено: компаний — ${polises.length}, проектов — ${projects.length}, событий — ${events.length}, из них исправлений оснований — ${corrections}. Прежние файлы — ${aside}`,
);
