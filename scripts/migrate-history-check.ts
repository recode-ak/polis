/**
 * Сверка разового переноса истории: все чтения прежнего кода на прежних файлах
 * против нового кода — на новых файлах или у живого сервиса. Новый код — тот,
 * где лежит сама сверка. Удалить вместе с `migrate-history.ts`.
 *
 *   bun scripts/migrate-history-check.ts <прежний код> <прежние данные> <новые данные | адрес сервиса>
 *
 * Печатает «равно» или где разошлось — без значений: в них живые слова. Файлы
 * читает с копии: приложение ведёт в каталоге данных журнал.
 */
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GuestCaller, Trace, UserCaller } from 'dmg-core';
import { HttpCommandTransport } from 'dmg-core/app';

type Json = null | string | number | boolean | Json[] | { [key: string]: Json };
type Fields = { readonly [key: string]: Json };
/** Ответ операции: значение или код отказа. */
type Read = (uc: string, input: object, by?: string) => Promise<Json>;
/** Запись прежней истории компании: слова и их редакции — общими полями. */
type OldRecord = Fields & {
  readonly kind: string;
  readonly no: number;
  readonly at: number;
  readonly text?: string;
  readonly previous?: { text: string; correctedAt: number }[];
};

const POLIS = 'polis.polis.json';
const PROJECTS = 'projects.project.json';
const FILES = [POLIS, PROJECTS, 'events.json'];
const MODULE: Readonly<Record<string, string>> = {
  listPolises: 'polis',
  getPolis: 'polis',
  getPolisHistory: 'polis',
  getHistory: 'history',
};
const SILENT = { info() {}, warn() {}, error() {}, debug() {} };
const temporary: string[] = [];

/** Как придёт по сети: без полей, которых нет. */
const jsonOf = (value: unknown): Json => JSON.parse(JSON.stringify(value));

/** Сервис знает имена людей, сверка — нет: остаются uuid. */
function nameless(value: Json): Json {
  if (Array.isArray(value)) return value.map(nameless);
  if (value === null || typeof value !== 'object') return value;
  const { personId } = value;
  if (typeof personId === 'string') return { personId };
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [key, nameless(inner)]),
  );
}

/** Что сверять — по прежним файлам, а не по ответам: пропуск был бы не виден. */
function idsOf(data: string, name: string): string[] {
  const file = join(data, name);
  if (!existsSync(file)) return [];
  const rows = JSON.parse(readFileSync(file, 'utf8')) as { uuid: string }[];
  return rows.map(({ uuid }) => uuid);
}

/** Чтения кода из `root` на копии файлов `data`. */
async function readerOf(root: string, data: string): Promise<Read> {
  const { App } = await import(join(root, 'runners/assembly/src/index.ts'));
  const core = await import(Bun.resolveSync('dmg-core', root));
  const dataDir = mkdtempSync(join(tmpdir(), 'migrate-check-'));
  temporary.push(dataDir);
  for (const name of FILES) {
    const file = join(data, name);
    if (existsSync(file)) copyFileSync(file, join(dataDir, name));
  }
  const env = { mode: 'test', dataDir, users: { people: [] } };
  const app = new App(env, { logger: SILENT });
  return async (uc, input, by) => {
    const caller = by
      ? new core.UserCaller({ uuid: by })
      : new core.GuestCaller();
    const trace = core.Trace.fromRequest(requestOf());
    const module = MODULE[uc] ?? 'projects';
    const res = await app.dispatchByName(module, { uc, input }, caller, trace);
    return jsonOf(res.ok ? res.value : { refused: res.error.code });
  };
}

/** Чтения живого сервиса. */
function serviceReader(url: string): Read {
  const app = 'migrate-check';
  const service = new HttpCommandTransport({ url, app, logger: SILENT });
  return async (uc, input, by) => {
    const caller = by ? new UserCaller({ uuid: by }) : new GuestCaller();
    const trace = Trace.fromRequest(requestOf());
    const module = MODULE[uc] ?? 'projects';
    const res = await service.send(module, { uc, input }, caller, trace);
    return nameless(jsonOf(res.ok ? res.value : { refused: res.error.code }));
  };
}

const requestOf = () => ({
  requestId: crypto.randomUUID(),
  channel: { name: 'migrate-check' },
});

/** Прежняя история компании — какой её отдаёт `getHistory`. */
function polisHistory(records: readonly OldRecord[]): Json {
  const said: Record<string, string> = {};
  const fixes: { sortAt: number; said: object }[] = [];
  const shown = records.map(({ text, previous = [], ...record }) => {
    const { kind, no, at, by } = record;
    if (text === undefined) return record;
    const field = { described: 'description', voicePath: 'voicePath' }[kind];
    if (field || kind === 'registered' || kind === 'renamed') {
      const name = field ?? 'name';
      const was = { [name]: said[name] ?? null };
      said[name] = text;
      return { ...record, [name]: text, ...(kind !== 'registered' && { was }) };
    }
    const texts = [...previous.map((edition) => edition.text), text];
    const days = [at, ...previous.map(({ correctedAt }) => correctedAt)];
    let sortAt = 0;
    previous.forEach(({ text: was, correctedAt }, i) => {
      sortAt = Math.max(sortAt, correctedAt);
      const fix = { record: no, field: 'basis', text: texts[i + 1] };
      const about = { kind: 'wordsCorrected', at: correctedAt, by };
      fixes.push({ sortAt, said: { ...about, ...fix, was: { text: was } } });
    });
    const editions = texts.map((words, i) => ({ text: words, at: days[i] }));
    const now = editions.pop();
    const former = editions.length > 0 ? { previous: editions } : {};
    return { ...record, basis: { ...now, ...former } };
  });
  const added = fixes
    .sort((a, b) => a.sortAt - b.sortAt)
    .map(({ said }, i) => ({ ...said, no: records.length + 1 + i }));
  return jsonOf({ object: 'polis', records: [...shown, ...added] });
}

/** Прежняя история проекта: у срока стадии «не было» — теперь `null`. */
function projectHistory(records: readonly Fields[]): Json {
  const shown = records.map((record) => {
    if (record.kind !== 'stageDueMoved') return record;
    const { due = null, was } = record;
    return { ...record, due, was: { due: null, ...(was as Fields) } };
  });
  return jsonOf({ object: 'project', records: shown });
}

/** Путь первого расхождения; равны — `undefined`. */
function differenceOf(a: Json, b: Json, path = 'ответ'): string | undefined {
  if (a === b) return undefined;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return path;
  const [left, right] = [a as Fields, b as Fields];
  for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
    const [x, y] = [left[key], right[key]];
    const place = `${path}.${key}`;
    if (x === undefined || y === undefined) return place;
    const found = differenceOf(x, y, place);
    if (found) return found;
  }
  return undefined;
}

/** Все люди, которых называет ответ. */
function peopleOf(value: Json): string[] {
  if (value === null || typeof value !== 'object') return [];
  if ('personId' in value) return [value.personId as string];
  return Object.values(value).flatMap(peopleOf);
}

async function compare(
  oldData: string,
  old: Read,
  fresh: Read,
  isService: boolean,
): Promise<number> {
  let [reads, records, differences] = [0, 0, 0];
  const people = new Set<string>();
  const same = async (uc: string, input: object, by?: string) => {
    const was = await old(uc, input, by);
    check([uc, ...Object.values(input), by], was, await fresh(uc, input, by));
    for (const person of peopleOf(was)) people.add(person);
  };
  const check = (read: unknown[], was: Json, now: Json) => {
    reads++;
    const refused = (was as Fields).refused;
    const place = refused
      ? `прежний код отказал, ${refused}`
      : differenceOf(was, now);
    if (!place) return;
    differences++;
    console.log(`❌ ${read.filter(Boolean).join(' ')}: ${place}`);
  };
  const history = async (
    uc: string,
    input: object,
    objectId: string,
    asNew: (records: never[]) => Json,
  ) => {
    const was = (await old(uc, input)) as { records: Json[] };
    const now = await fresh('getHistory', { objectId });
    check([uc, objectId], asNew(was.records as never[]), now);
    for (const person of peopleOf(was)) people.add(person);
    records += was.records.length;
  };

  await same('listPolises', {});
  for (const polisId of idsOf(oldData, POLIS)) {
    await same('getPolis', { polisId });
    await same('listProjects', { polisId });
    await history('getPolisHistory', { polisId }, polisId, polisHistory);
  }
  for (const projectId of idsOf(oldData, PROJECTS)) {
    await same('getProject', { projectId });
    await history(
      'getProjectHistory',
      { projectId },
      projectId,
      projectHistory,
    );
  }
  // Другим приложениям сервис этого чтения не открывает.
  if (!isService) {
    for (const person of people) await same('listOpenProjects', {}, person);
  }
  console.log(
    differences === 0
      ? `✅ равно: чтений — ${reads}, прежних записей истории — ${records}`
      : `❌ разошлось чтений — ${differences} из ${reads}`,
  );
  return differences;
}

const [oldCode, oldData, now] = process.argv.slice(2);
if (!oldCode || !oldData || !now) {
  console.error(
    '❌ нужны прежний код, прежние данные и новые данные или адрес',
  );
  process.exit(1);
}
try {
  const old = await readerOf(oldCode, oldData);
  const isService = now.startsWith('http');
  const fresh = isService
    ? serviceReader(now)
    : await readerOf(join(import.meta.dir, '..'), now);
  process.exitCode =
    (await compare(oldData, old, fresh, isService)) > 0 ? 1 : 0;
} finally {
  for (const dir of temporary) rmSync(dir, { recursive: true });
}
