/**
 * Разовый перенос: стадии живых проектов — во вложенные цели. Сервис на это
 * время стоит. Удалить после переноса вместе с `move-stages.test.ts` и
 * `backend/projects/src/move-stages.ts`. Договор —
 * `work/works/2026-12-29-nested-goals/step-2.md`.
 *
 *   bun scripts/move-stages.ts <каталог данных> [--project <id,id>] [--dry]
 *   bun scripts/move-stages.ts <каталог данных> --back [--dry]
 *
 * Меняет `projects.project.json` и `events.json`. Сначала всё считается и
 * сверяется в памяти: не сошлось — данные прежние. Прежние файлы откладываются
 * рядом, в `<данные>.stages-<время>`, до первой подмены; пока перенос не
 * кончен, каталог зовётся `<данные>.stages-started`: есть он — только `--back`.
 * `--back` отменяет последний перенос и ничего не удаляет. Замок данных держит
 * от первого чтения до конца сверки. Людей в выводе называет по id.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { EventFile } from '@polis/be-app';
import { checkRecords } from '@polis/be-history';
import { PolisJsonRepo } from '@polis/be-polis';
import { ProjectJsonRepo } from '@polis/be-projects';
import { ok } from 'dmg-core';
import { JsonFile } from 'dmg-core/app';
import * as v from 'valibot';
import {
  acceptorOf,
  differs,
  eventIdOf,
  goalIdOf,
  hadOtherManager,
  type Project,
  projectsOf,
  Refusal,
  type Replayed,
  type Row,
  Rows,
  replay,
} from '../backend/projects/src/move-stages';
import { DataLock } from '../runners/assembly/src/data-lock';

const PROJECTS = 'projects.project.json';
const EVENTS = 'events.json';
/** Порядок подмены: пока встали одни события, дела читаются по-старому. */
const FILES = [EVENTS, PROJECTS] as const;

/** Пройденный шаг записи — чтобы тест оборвал после него. */
export type Step = 'drafted' | 'aside' | 'events' | 'projects';
type Options = {
  readonly dry?: boolean;
  /** Сколько ждать замок, мс; нет — как сервис. */
  readonly patience?: number;
};
type MoveOptions = Options & {
  /** Нет — все проекты со стадиями. */
  readonly projectIds?: readonly string[];
  readonly onStep?: (step: Step) => void;
};

/** Два файла целиком, как они лежат: разбор схемой переставил бы поля строк. */
type Files = {
  readonly projects: readonly unknown[];
  readonly events: readonly unknown[];
};

/** Рядом с данными: `data.*` git не видит, а переименовать можно разом. */
function placesOf(dataDir: string) {
  const near = (name: string) => `${dataDir}.stages-${name}`;
  const stamp = new Date().toISOString().replace(/[-:.]/g, '');
  return {
    ...{ draft: near('tmp'), started: near('started') },
    ...{ finished: near(stamp), undone: near(`undone-${stamp}`) },
    snapshots: join(dirname(dataDir), 'db-backups'),
    snapshotsAway: join(dirname(dataDir), `db-backups.${stamp}`),
  };
}

const list = async (dir: string, name: string): Promise<unknown[]> =>
  v.parse(v.array(v.unknown()), await new JsonFile(join(dir, name)).read());

async function read(dir: string): Promise<Files> {
  const events = await list(dir, EVENTS);
  return { projects: await list(dir, PROJECTS), events };
}

const parsed = ({ projects }: Files): Project[] => projectsOf(projects);

const rowsOf = ({ events }: Files): Row[] => v.parse(Rows, events);

/** Каким значение вернётся из файла: без полей, которых нет. */
const stored = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** `work` под замком данных; занят — отказ. */
async function locked(
  dataDir: string,
  { patience }: Options,
  work: () => Promise<string[]>,
): Promise<string[]> {
  if (!existsSync(join(dataDir, PROJECTS))) {
    throw new Refusal(`${dataDir}: нет ${PROJECTS}`);
  }
  const res = await new DataLock(dataDir, patience).run(async () =>
    ok(await work()),
  );
  if (!res.ok) throw new Refusal('данные заняты: их держит другое действие');
  return res.value;
}

/** Переносит стадии; `dry` — только считает. Возвращает, что сказать. */
export function moveStages(
  dir: string,
  options: MoveOptions = {},
): Promise<string[]> {
  const dataDir = resolve(dir);
  return locked(dataDir, options, async () => {
    const places = placesOf(dataDir);
    if (existsSync(places.started)) {
      throw new Refusal(
        `перенос уже начинали и не кончили, ${places.started}: путь назад — ключ --back`,
      );
    }
    const before = await read(dataDir);
    const moved = replayAll(before, options.projectIds);
    if (moved.length === 0) return ['Стадий нет: переносить нечего'];
    const after = await changed(before, moved);
    await verify(before, after, moved);
    const said = await report(dataDir, before, after, moved);
    if (options.dry) return [...said, '', 'Ничего не записано: --dry'];
    await write(dataDir, after, options.onStep);
    try {
      await verify(before, await read(dataDir), moved);
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      throw new Refusal(
        `записано, но не сошлось — верни ключом --back: ${why}`,
      );
    }
    renameSync(places.started, places.finished);
    rmSync(places.draft, { recursive: true });
    return [...said, '', `Перенесено. Прежние файлы — ${places.finished}`];
  });
}

/** Все проекты разом: отказы видны сразу, а не по одному. */
function replayAll(
  before: Files,
  projectIds: readonly string[] | undefined,
): Replayed[] {
  const all = parsed(before);
  const wanted =
    projectIds ??
    all
      .filter(({ stages, dropped }) => stages.length + dropped.length > 0)
      .map(({ uuid }) => uuid);
  const rows = Map.groupBy(rowsOf(before), ({ objectId }) => objectId);
  const refusals: string[] = [];
  const moved = wanted.flatMap((id) => {
    try {
      const project = all.find(({ uuid }) => uuid === id);
      if (!project) throw new Refusal('такого проекта нет');
      return [replay(project, rows.get(id) ?? [], all)];
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      refusals.push(`${id}: ${error.message}`);
      return [];
    }
  });
  if (refusals.length > 0) throw new Refusal(refusals.join('\n'));
  return moved;
}

/** Оба файла после переноса; строки событий складывает тот же `EventFile`. */
async function changed(
  before: Files,
  moved: readonly Replayed[],
): Promise<Files> {
  const ids = new Set(moved.map(({ project }) => project.uuid));
  const projects = before.projects.map((row) =>
    ids.has(uuidOf(row))
      ? {
          ...(row as object),
          ...{ stages: [], stageDueMoves: 0, addedAfterStart: 0 },
        }
      : row,
  );
  const goals = moved.flatMap(({ stages }) =>
    stages.map(({ goal }) => goal.snapshot()),
  );
  let events = before.events;
  const file = new EventFile({
    read: async () => events,
    write: async (rows) => {
      events = v.parse(v.array(v.unknown()), rows);
    },
  });
  await file.put(
    moved.flatMap((one) =>
      one.events.map(({ eventId, goalId, event }) => ({
        ...{ eventId, aggregateId: goalId },
        ...event,
      })),
    ),
  );
  return {
    projects: stored([...projects, ...goals]),
    events: stored(events),
  };
}

const uuidOf = (row: unknown): string =>
  v.parse(v.looseObject({ uuid: v.string() }), row).uuid;

/** Сверка по содержимому двух файлов: до записи — в памяти, после — с диска. */
async function verify(
  before: Files,
  after: Files,
  moved: readonly Replayed[],
): Promise<void> {
  const same = (what: string, was: unknown, now: unknown) => {
    if (JSON.stringify(was) === JSON.stringify(now)) return;
    throw new Refusal(`сверка: ${what}`);
  };
  const count = before.events.length;
  same(
    'прежние записи изменились',
    before.events,
    after.events.slice(0, count),
  );
  const [was, rows] = [rowsOf(before), rowsOf(after)];
  const uuids = new Set(rows.map(({ uuid }) => uuid));
  same('записи повторяются', after.events.length, uuids.size);

  const now = parsed(after);
  const ids = new Set(moved.map(({ project }) => project.uuid));
  const emptied = { stages: [], stageDueMoves: 0, addedAfterStart: 0 };
  before.projects.forEach((row, at) => {
    const wanted = ids.has(uuidOf(row))
      ? { ...(row as object), ...emptied }
      : row;
    same(`дело ${uuidOf(row)} изменилось`, wanted, after.projects[at]);
  });
  let [goals, records] = [0, 0];
  for (const { project } of moved) {
    const about = was.filter((row) => row.objectId === project.uuid);
    for (const { stage } of project.stages) {
      const id = goalIdOf(project.uuid, stage);
      const where = `${project.uuid}, стадия ${stage}`;
      const goal = now.find(({ uuid }) => uuid === id);
      const wrong = differs(project, stage, goal);
      if (wrong) throw new Refusal(`${where}: ${wrong}`);
      // Счёт свой, не из повтора: записи о стадии и исправления их слов.
      const own = about.filter((row) => row.stage === stage);
      const numbers = new Set<unknown>(own.map(({ no }) => no));
      const fixes = about.filter(({ record }) => numbers.has(record));
      const wanted = own.length + fixes.length;
      const has = rows.filter(({ objectId }) => objectId === id);
      same(`${where}: записей не столько`, wanted, has.length);
      same(`${where}: номер последней записи`, wanted, goal?.lastRecord);
      goals += 1;
      records += wanted;
    }
  }
  same('дел не столько', before.projects.length + goals, after.projects.length);
  same('записей не столько', count + records, after.events.length);

  const still = <T>(rows: T) => ({
    read: async () => rows,
    write: async () => {},
  });
  const all = await new ProjectJsonRepo(still(after.projects)).findAll();
  const readable = all.map(({ uuid }) => uuid);
  await checkRecords(new EventFile(still(after.events)), readable);
}

/** Черновик рядом, прежние — в сторону целиком, затем подмена. */
async function write(
  dataDir: string,
  after: Files,
  onStep: (step: Step) => void = () => {},
): Promise<void> {
  const { draft, started } = placesOf(dataDir);
  // Недописанный черновик прежней попытки; отложенных ещё не было.
  rmSync(draft, { recursive: true, force: true });
  const [old, fresh] = [join(draft, 'before'), join(draft, 'after')];
  mkdirSync(old, { recursive: true });
  for (const name of FILES) {
    copyFileSync(join(dataDir, name), join(old, name));
  }
  await new JsonFile(join(fresh, PROJECTS)).write(after.projects);
  await new JsonFile(join(fresh, EVENTS)).write(after.events);
  onStep('drafted');
  renameSync(old, started);
  onStep('aside');
  renameSync(join(fresh, EVENTS), join(dataDir, EVENTS));
  onStep('events');
  renameSync(join(fresh, PROJECTS), join(dataDir, PROJECTS));
  onStep('projects');
}

/** Счёт, таблица id и кто принимает: теперь и после. */
async function report(
  dataDir: string,
  before: Files,
  after: Files,
  moved: readonly Replayed[],
): Promise<string[]> {
  const polises = await new PolisJsonRepo(
    join(dataDir, 'polis.polis.json'),
  ).findAll();
  const all = parsed(after);
  const stages = moved.flatMap(({ project }) => project.stages);
  const count = (state: string) =>
    stages.filter((stage) => stage.state === state).length;
  const back = stages.filter(
    ({ state, returned }) => state === 'started' && returned,
  );
  const records = after.events.length - before.events.length;
  const said = [
    `Проектов — ${moved.length}, стадий — ${stages.length}: принято — ${count('accepted')}, сдано — ${count('submitted')}, в работе — ${count('started')}, впереди — ${count('next')}. Возвращены и не сданы снова — ${back.length}. Записей у вложенных — ${records}`,
  ];
  for (const { project, stages } of moved) {
    const { uuid, name, polisId, managerId, acceptorId } = project;
    said.push('', `Проект «${name}» ${uuid}, полис ${polisId}`);
    for (const { stage, goal } of stages) {
      const { state } = project.stages.find((one) => one.stage === stage) ?? {};
      said.push(`  стадия ${stage}, ${state}: «${goal.name}» → ${goal.uuid}`);
    }
    const names = stages.map(({ goal }) => goal.name);
    const twice = new Set(names.filter((one, at) => names.indexOf(one) !== at));
    for (const one of twice) said.push(`  имя повторяется: «${one}»`);

    const polis = polises.find((one) => one.uuid === polisId);
    const organizers = (polis?.snapshot().members ?? [])
      .filter(({ personId }) => polis?.isOrganizedBy(personId))
      .map(({ personId }) => personId);
    const first = stages[0]?.goal;
    const next = first && acceptorOf(all, first);
    const isGone = next && !next.isNamed && !polis?.hasMember(next.personId);
    said.push(
      `  принимает сейчас: ${acceptorId ? `названный ${acceptorId}` : `любой организатор — ${organizers.join(', ')}`}`,
      `  станет: ${next?.isNamed ? 'названный' : 'руководитель'} ${next?.personId}${isGone ? ' — вышел из полиса, принимать некому, пока не назовут' : ''}`,
    );
    if (hadOtherManager(rowsOf(before), uuid)) {
      said.push(
        `  руководителя меняли: в записи о заведении вложенных — нынешний, ${managerId}`,
      );
    }
  }
  return said;
}

/**
 * Отменяет последний перенос: вложенные из стадий и всё внутри них убирает,
 * стадии ставит на место, остальное записанное после — цело. Прежним файлом
 * целиком не вернуть: пропали бы записи чужих дел и задач. Оборвался — повторить.
 */
export function takeBack(
  dir: string,
  options: Options = {},
): Promise<string[]> {
  const dataDir = resolve(dir);
  return locked(dataDir, options, async () => {
    const places = placesOf(dataDir);
    const aside = lastAside(dataDir, places.started);
    const [old, now] = [await read(aside), await read(dataDir)];
    const { files, gone, ids } = without(old, now);
    const snapshots = snapshotsWith(places.snapshots, ids);

    const transferred = new Set(rowsOf(old).map(({ uuid }) => eventIdOf(uuid)));
    const lost = rowsOf(now).filter(
      ({ uuid, objectId }) => gone.has(objectId) && !transferred.has(uuid),
    );
    const inside = await tasksOf(dataDir, gone);
    const said = [
      `Отменяется перенос из ${aside}`,
      `Вложенных уйдёт — ${gone.size}, снимков отодвинется — ${snapshots.length}, задач останется без цели — ${inside.length}`,
      `Записано во вложенных после переноса и пропадёт — ${lost.length}`,
      ...lost.map(
        ({ event, objectId, no, at }) =>
          `  ${objectId}, запись ${no}, ${event.split('.').at(-1)}, ${new Date(at).toISOString()}`,
      ),
      ...inside.map((uuid) => `  задача без цели: ${uuid}`),
    ];
    if (options.dry) return [...said, '', 'Ничего не записано: --dry'];

    mkdirSync(places.undone);
    for (const name of FILES) {
      copyFileSync(join(dataDir, name), join(places.undone, name));
    }
    // Дела последними: по ним повтор находит, что ещё убрать.
    await new JsonFile(join(dataDir, EVENTS)).write(files.events);
    await new JsonFile(join(dataDir, PROJECTS)).write(files.projects);
    if (snapshots.length > 0) mkdirSync(places.snapshotsAway);
    for (const name of snapshots) {
      renameSync(
        join(places.snapshots, name),
        join(places.snapshotsAway, name),
      );
    }
    renameSync(aside, join(places.undone, 'before'));
    rmSync(places.draft, { recursive: true, force: true });
    return [...said, '', `Возвращено. Перенесённое — ${places.undone}`];
  });
}

/** Незаконченный перенос, нет его — последний законченный. */
function lastAside(dataDir: string, started: string): string {
  if (existsSync(started)) return started;
  const finished = new RegExp(`^${basename(dataDir)}\\.stages-\\d+T\\d+Z$`);
  const last = readdirSync(dirname(dataDir))
    .filter((name) => finished.test(name))
    .sort()
    .at(-1);
  if (!last) throw new Refusal('возвращать нечего: отложенных файлов нет');
  return join(dirname(dataDir), last);
}

/** Нынешние файлы без вложенных из стадий; `ids` — только они сами. */
function without(old: Files, now: Files) {
  const planned = parsed(old).filter(({ stages }) => stages.length > 0);
  const all = parsed(now);
  // Не перенесён или уже возвращён — стадии при нём, трогать его нечего.
  const plans = new Map(
    planned
      .filter(({ uuid }) => {
        const current = all.find((one) => one.uuid === uuid);
        return current && current.stages.length === 0;
      })
      .map((project) => [project.uuid, project]),
  );
  const ids = planned.flatMap(({ uuid, stages }) =>
    stages.map(({ stage }) => goalIdOf(uuid, stage)),
  );
  const gone = new Set(ids);
  for (let size = 0; size !== gone.size; ) {
    size = gone.size;
    for (const { uuid, nested } of all) {
      if (nested && gone.has(nested.goalId)) gone.add(uuid);
    }
  }
  const projects = now.projects.flatMap((row) => {
    const uuid = uuidOf(row);
    if (gone.has(uuid)) return [];
    const plan = plans.get(uuid);
    if (!plan) return [row];
    const { stages, stageDueMoves, addedAfterStart } = plan;
    return [
      { ...(row as object), ...{ stages, stageDueMoves, addedAfterStart } },
    ];
  });
  const rows = rowsOf(now);
  const events = now.events.filter(
    (_, at) => !gone.has(rows[at]?.objectId ?? ''),
  );
  return { files: { projects, events }, gone, ids };
}

/** Снимки, где вложенные уже есть: следующий счёл бы их пропажей и отказал. */
const snapshotsWith = (dir: string, ids: readonly string[]): string[] =>
  !existsSync(dir)
    ? []
    : readdirSync(dir).filter((name) => {
        const file = join(dir, name, 'data', EVENTS);
        if (!existsSync(file)) return false;
        const text = readFileSync(file, 'utf8');
        return ids.some((id) => text.includes(id));
      });

const TaskRows = v.array(
  v.looseObject({ uuid: v.string(), goalId: v.optional(v.string()) }),
);

/** Открытые и закрытые задачи этих целей; самих задач возврат не трогает. */
async function tasksOf(dataDir: string, goals: ReadonlySet<string>) {
  const file = new JsonFile(join(dataDir, 'projects.task.json'));
  return v
    .parse(TaskRows, (await file.read()) ?? [])
    .filter(({ goalId }) => goalId !== undefined && goals.has(goalId))
    .map(({ uuid }) => uuid);
}

/** Разбор ключей; незнакомый — отказ, а не молчаливый перенос всего. */
function run(args: readonly string[]): Promise<string[]> {
  const [dir, ...keys] = args;
  if (!dir || dir.startsWith('-')) throw new Refusal('нужен каталог данных');
  const [flags, projectIds] = [new Set<string>(), [] as string[]];
  for (let at = 0; at < keys.length; at += 1) {
    const key = keys[at] ?? '';
    if (key === '--project') {
      at += 1;
      projectIds.push(...(keys[at] ?? '').split(',').filter(Boolean));
      if (projectIds.length === 0) throw new Refusal('--project: нужны id');
    } else if (key === '--dry' || key === '--back') flags.add(key);
    else throw new Refusal(`незнакомый ключ: ${key}`);
  }
  const dry = flags.has('--dry');
  const named = projectIds.length > 0;
  if (!flags.has('--back')) {
    return moveStages(dir, { dry, ...(named && { projectIds }) });
  }
  if (named) throw new Refusal('--back отменяет весь последний перенос');
  return takeBack(dir, { dry });
}

if (import.meta.main) {
  const since = performance.now();
  try {
    const said = await run(process.argv.slice(2));
    console.log(said.join('\n'));
    console.log(`Заняло ${Math.round(performance.now() - since)} мс`);
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    console.error(`❌ ${error.message}`);
    process.exitCode = 1;
  }
}
