/**
 * Разовый перенос: история из компаний и проектов — в `events.json`. Каждая
 * прежняя запись повторяется действием нового агрегата с её автором и мигом,
 * поэтому состояние и события сходятся сами. Сервис на это время стоит. Удалить
 * после выпуска вместе с `migrate-history-check.ts`.
 *
 *   bun scripts/migrate-history.ts <каталог данных> <куда отложить прежние файлы>
 *
 * Сначала всё повторяется в памяти: разошлось или отказало — не записано
 * ничего. Имён и слов в выводе нет.
 */
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { EventFile } from '@polis/be-app';
import { PolisJsonRepo } from '@polis/be-polis';
import { ProjectJsonRepo } from '@polis/be-projects';
import { PolisAr } from '@polis/domain/polis';
import { ProjectAr } from '@polis/domain/projects';
import { RecordWords } from '@polis/kernel';
import type { Result } from 'dmg-core';
import { JsonFile } from 'dmg-core/app';
import type { HistoryState } from '../platform/domain/src/history/history/history.state';

/** Прежняя запись: поля те же, что у события, автор — всегда человек. */
type Said<O> = Extract<HistoryState, { object: O }>['records'][number] & {
  readonly by: string;
};
type OldObject<R> = { readonly uuid: string; readonly records: readonly R[] };
type OldProject = OldObject<Said<'project'>> & { readonly polisId: string };

/** Запись компании до приведения: имена двух полей и редакции — свои. */
type OldPolisRecord = {
  readonly kind: string;
  readonly at: number;
  readonly by: string;
  readonly text?: string;
  readonly basis?: string;
  readonly previousBasis?: readonly { text: string; correctedAt: number }[];
};

const [dataDir = '', aside = ''] = process.argv.slice(2);
if (!dataDir || !aside) fail('нужны каталог данных и куда отложить прежнее');
const POLIS = 'polis.polis.json';
const PROJECTS = 'projects.project.json';

function fail(reason: string): never {
  console.error(`❌ ${reason}. Ничего не записано`);
  process.exit(1);
}

async function rowsOf<T extends OldObject<unknown>>(name: string) {
  const rows = ((await new JsonFile(join(dataDir, name)).read()) ?? []) as T[];
  if (rows.some(({ records }) => !Array.isArray(records))) {
    fail(`${name}: записей внутри нет — файл уже перенесён`);
  }
  return rows;
}

/** Где повтор остановился: чей объект и какая запись. */
const placeOf = (uuid: string, { no, kind }: { no: number; kind: string }) =>
  `${uuid}, запись ${no}, ${kind}`;

function done(res: Result<unknown, { code: string }>, place: string): void {
  if (!res.ok) fail(`${place}: действие отказало, ${res.error.code}`);
}

/** Событие каждой записи — та же запись, сверх неё только `was`. */
function check(
  { uuid, records }: OldObject<{ no: number; kind: string }>,
  events: readonly { name: string; payload: unknown }[],
): void {
  records.forEach((record, i) => {
    const { was: _, ...said } = (events[i]?.payload ?? {}) as { was?: object };
    const kind = events[i]?.name.split('.').at(-1);
    if (!Bun.deepEquals({ kind, ...said }, record)) {
      fail(`${placeOf(uuid, record)}: событие разошлось с записью`);
    }
  });
}

/** Запись компании полями события, основание — первой редакции. */
function polisRecord(record: OldPolisRecord): Said<'polis'> {
  const { text, previousBasis, ...said } = record;
  const { kind, by } = record;
  return {
    ...said,
    ...(previousBasis?.[0] && { basis: previousBasis[0].text }),
    ...((kind === 'registered' || kind === 'left') && { personId: by }),
    ...(kind === 'described' && { description: text }),
    ...(kind === 'voicePath' && { voicePath: text }),
  } as unknown as Said<'polis'>;
}

function sayToPolis(polis: PolisAr, said: Said<'polis'>) {
  const { by, at } = said;
  switch (said.kind) {
    case 'renamed':
      return polis.rename(said.name, by, at);
    case 'described':
      return polis.describe(said.description, by, at);
    case 'voicePath':
      return polis.setVoicePath(said.voicePath, by, at);
    case 'accepted':
      return polis.accept(said, by, at);
    case 'voiceGranted':
      return polis.grantVoice(said, by, at);
    case 'voiceRevoked':
      return polis.revokeVoice(said, by, at);
    case 'excluded':
      return polis.exclude(said, by, at);
    case 'left':
      return polis.leave(said.basis, by, at);
    case 'organizerAdded':
      return polis.addOrganizer(said, by, at);
    case 'organizerRemoved':
      return polis.removeOrganizer(said, by, at);
    case 'leaderChanged':
      return polis.changeLeader(said, by, at);
    default:
      return fail(`незнакомый вид записи компании: ${said.kind}`);
  }
}

/** Дни, где время не идёт назад: сортировка по ним не меняет порядок своих. */
function steady(days: readonly number[]): number[] {
  let last = 0;
  return days.map((day) => {
    last = Math.max(last, day);
    return last;
  });
}

/**
 * Исправления оснований всех записей по дням: номеров у них не было, поэтому
 * они встают после записей.
 */
const correctionsOf = (records: readonly (OldPolisRecord & { no: number })[]) =>
  records
    .flatMap(({ no: record, by, basis = '', previousBasis = [] }) => {
      const days = steady(previousBasis.map((edition) => edition.correctedAt));
      return previousBasis.map(({ text: was, correctedAt: at }, i) => {
        const next = previousBasis[i + 1]?.text ?? basis;
        return { record, by, at, was, basis: next, sortAt: days[i] ?? at };
      });
    })
    .sort((a, b) => a.sortAt - b.sortAt);

function replayPolis(row: OldObject<OldPolisRecord & { no: number }>) {
  const { uuid } = row;
  const records = row.records.map(polisRecord);
  const [first, ...rest] = records;
  if (first?.kind !== 'registered') fail(`${uuid}: нет регистрации`);
  const { name, by: leaderId, at } = first;
  const created = PolisAr.create({ uuid, name, leaderId }, at);
  if (!created.ok) fail(`${uuid}: не завелась`);
  const polis = created.value;
  for (const said of rest) done(sayToPolis(polis, said), placeOf(uuid, said));
  const corrections = correctionsOf(row.records);
  for (const fix of corrections) {
    done(
      polis.correctBasis(fix, fix.by, fix.at),
      `${uuid}, исправление записи ${fix.record}`,
    );
  }
  const events = polis.pullEvents();
  check({ uuid, records }, events);
  return { polis, events, corrections: corrections.length };
}

/** Одно действие на запись; деление забирает и записи о частях. */
function sayToProject(
  project: ProjectAr,
  said: Said<'project'>,
  before: readonly Said<'project'>[],
  after: readonly Said<'project'>[],
) {
  const { by, at } = said;
  switch (said.kind) {
    case 'changed':
      return project.changeDetails(said, by, at);
    case 'managerAssigned':
      return project.assignManager(said, by, at);
    case 'stageAdded': {
      const { name, result, check, due, before: next } = said;
      const input = { name, result, check, due, before: next };
      return project.addStage(input, by, at);
    }
    case 'stageChanged':
      return project.changeStage(said, by, at);
    case 'stageDueMoved':
      return project.moveStageDue(said, by, at);
    case 'stageSplit': {
      const parts = partsOf(said.stage, after);
      return project.splitStage({ ...said, parts }, by, at);
    }
    case 'stageRemoved':
      return project.removeStage(said, by, at);
    case 'stageStarted':
      return project.startStage(said.stage, by, at);
    case 'stageSubmitted':
      return project.submitStage(said, by, at);
    case 'stageAccepted': {
      const basis = said.customer === undefined ? 'own' : 'customer';
      return project.acceptStage({ ...said, basis }, by, at);
    }
    case 'stageReturned':
      return project.returnStage(said, by, at);
    case 'completed':
      return project.complete(by, at);
    case 'stopped':
      return project.stop(said.reason, by, at);
    case 'wordsCorrected': {
      const was = new RecordWords(before).find(said.record, said.field)?.text;
      return project.correctWords({ ...said, was }, by, at);
    }
    default:
      return fail(`незнакомый вид записи проекта: ${said.kind}`);
  }
}

/** Части деления — записи сразу за ним. */
function partsOf(stage: number, after: readonly Said<'project'>[]) {
  const parts = [];
  for (const said of after) {
    if (said.kind !== 'stageAdded' || said.splitFrom !== stage) break;
    const { name, result, check } = said;
    parts.push({ name, result, check });
  }
  return parts;
}

function replayProject({ uuid, polisId, records }: OldProject) {
  const [first] = records;
  if (first?.kind !== 'created') fail(`${uuid}: нет записи о заведении`);
  const { name, result, managerId, customer, due, by, at } = first;
  const input = { uuid, polisId, name, result, managerId, customer, due };
  const created = ProjectAr.create(input, by, at);
  if (!created.ok) fail(`${uuid}: не завёлся`);
  const project = created.value;
  for (let i = 1; i < records.length; i++) {
    const said = records[i] as Said<'project'>;
    const after = records.slice(i + 1);
    done(
      sayToProject(project, said, records.slice(0, i), after),
      placeOf(uuid, said),
    );
    if (said.kind === 'stageSplit') i += partsOf(said.stage, after).length;
  }
  const events = project.pullEvents();
  if (events.length !== records.length) fail(`${uuid}: событий не столько`);
  check({ uuid, records }, events);
  nameBackwardDays(uuid, records);
  return { project, events };
}

/**
 * Последний ход теперь — самый поздний день, а не день последней записи: где
 * часы шли назад, сверка ответов может разойтись именно в нём.
 */
function nameBackwardDays(uuid: string, records: OldProject['records']): void {
  records.forEach((said, i) => {
    const previous = records[i - 1];
    if (!previous || said.at >= previous.at) return;
    const place = placeOf(uuid, said);
    console.log(`⚠️  ${place}: день раньше, чем у записи ${previous.no}`);
  });
}

/** События объекта — как их кладёт в файл сервис, и по какому дню встать. */
function envelopes(
  aggregateId: string,
  events: ReturnType<PolisAr['pullEvents'] | ProjectAr['pullEvents']>,
) {
  const days = steady(events.map(({ payload }) => payload.at));
  return events.map((event, i) => {
    const eventId = crypto.randomUUID();
    return { ...event, aggregateId, eventId, sortAt: days[i] ?? 0 };
  });
}

const polises = (
  await rowsOf<OldObject<OldPolisRecord & { no: number }>>(POLIS)
).map(replayPolis);
const projects = (await rowsOf<OldProject>(PROJECTS)).map(replayProject);
const events = [
  ...polises.flatMap(({ polis, events }) => envelopes(polis.uuid, events)),
  ...projects.flatMap(({ project, events }) => envelopes(project.uuid, events)),
].sort((a, b) => a.sortAt - b.sortAt);

if (polises.length === 0) fail(`${dataDir}: компаний нет`);
if (existsSync(aside)) fail(`${aside} уже есть`);
mkdirSync(aside);
for (const name of [POLIS, PROJECTS]) {
  const file = join(dataDir, name);
  if (existsSync(file)) renameSync(file, join(aside, name));
}
const polisRepo = new PolisJsonRepo(join(dataDir, POLIS));
for (const { polis } of polises) await polisRepo.save(polis);
const projectRepo = new ProjectJsonRepo(join(dataDir, PROJECTS));
for (const { project } of projects) await projectRepo.save(project);
await new EventFile(join(dataDir, 'events.json')).put(events);

const corrections = polises.reduce((sum, one) => sum + one.corrections, 0);
console.log(
  `✅ Перенесено: компаний — ${polises.length}, проектов — ${projects.length}, событий — ${events.length}, из них исправлений оснований — ${corrections}. Прежние файлы — ${aside}`,
);
