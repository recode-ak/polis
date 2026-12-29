import { Database } from 'bun:sqlite';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { CompanyDaySqliteRepo, DaySummarySqliteRepo } from '@polis/be-reports';
import { ListPolisesUcDef } from '@polis/domain/polis/contract';
import { ListDealsUcDef } from '@polis/domain/projects/contract';
import {
  CollectDaySummariesJobDef,
  GetSummaryTimeUcDef,
  ListSummaryEntriesUcDef,
  ReportsModuleDef,
} from '@polis/domain/reports/contract';
import type { AppUser } from '@polis/kernel';
import {
  type AnyUseCaseDef,
  Caller,
  type InputOf,
  type OutputOf,
  Trace,
} from 'dmg-core';
import type { ApiApp } from 'dmg-core/app';
import {
  type Polis,
  placesOf,
  polisesOf,
} from '../../../../../backend/reports/src/day-summary/day-places';
import { App } from '../../../../../runners/assembly/src/index';
import { traps } from './hard';
import { HARD_DAY, HARD_PEOPLE, seedHard, tellHard } from './real-hard';
import { type Call, watchModel } from './real-model';
import { type Place, PlaceTree, placeIdOf } from './real-tree';
import { clockAt, lastBoundary, momentOf, nextBoundary } from './window';

// Проба итога дня настоящим сервисом: его сборка, его задание, его хранилища.
// Как запускать — step-3-checks.md, «Проба настоящего кода».

const { values: said } = parseArgs({
  options: {
    data: { type: 'string' },
    hard: { type: 'boolean', default: false },
    company: { type: 'string' },
    from: { type: 'string' },
    to: { type: 'string' },
    live: { type: 'boolean', default: false },
    out: { type: 'string' },
  },
});
function stop(why: string): never {
  console.error(why);
  process.exit(2);
}
const [MINUTE, HOUR] = [60_000, 3_600_000];

/** Настоящий путь, хотя бы самого каталога ещё не было. */
const realOf = (path: string): string =>
  existsSync(path)
    ? realpathSync(path)
    : join(realOf(dirname(path)), basename(path));
/** Внутри polis, этого или соседней копии. */
const inRepo = (path: string): boolean =>
  existsSync(join(path, 'runners/assembly/package.json')) ||
  (dirname(path) !== path && inRepo(dirname(path)));

if (!said.data === !said.hard) stop('Нужно одно из двух: --data или --hard');
if (!said.out) stop('Нужен --out: каталог вне репозитория');
const out = realOf(resolve(said.out));
if (inRepo(out)) stop('--out лежит внутри репозитория: в итогах слова людей');
if (existsSync(out) && readdirSync(out).length > 0)
  stop('--out не пуст: прежние итоги смешались бы с новыми');
const data = said.data && resolve(said.data);
if (data) {
  if (inRepo(realOf(data))) stop('--data внутри репозитория: нужна копия');
  if ([data, realOf(data)].some((path) => basename(path) === 'data'))
    stop('--data зовётся data: нужна копия под другим именем');
  if (!existsSync(join(data, 'polis.polis.json')))
    stop('В --data нет файла компаний');
  if (!said.from) stop('С --data нужен --from, ГГГГ-ММ-ДД');
}
const [firstDay, lastDay] = data
  ? [said.from ?? '', said.to ?? said.from ?? '']
  : [HARD_DAY, HARD_DAY];
const isDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day);
if (!isDay(firstDay) || !isDay(lastDay) || firstDay > lastDay)
  stop('--from и --to — дни ГГГГ-ММ-ДД, по порядку');

const { MODEL_URL: url, MODEL_NAME: name, MODEL_KEY: key } = process.env;
const effort = process.env.MODEL_EFFORT ?? '';
if (said.live && !(url && name && key))
  stop('Для --live нужны MODEL_URL, MODEL_NAME, MODEL_KEY');
const spec =
  said.live && url && name && key
    ? { url, name, key }
    : { url: 'http://model.invalid', name: 'поддельная', key: '-' };

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} с`;
const calls: Call[] = [];
/** Неудачи называет сам сервис: молчание, не JSON и не по схеме. */
const failures: string[] = [];
watchModel({
  live: said.live ? { url: spec.url, effort } : undefined,
  tell: tellHard,
  onCall: (call) => {
    calls.push(call);
    const { place, ms, input, output } = call;
    console.error(`${seconds(ms)}, токенов ${input}+${output}: ${place}`);
  },
});

// Работаем в своём каталоге: копия остаётся нетронутой, повторить можно на ней же.
const dataDir = mkdtempSync(join(tmpdir(), 'polis-real-'));
process.on('exit', () => rmSync(dataDir, { recursive: true, force: true }));
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => process.exit(130));
if (data) {
  const isNeeded = (path: string) => basename(path) !== 'oplog';
  cpSync(data, dataDir, { recursive: true, filter: isNeeded });
}

let now = Date.now();
const quiet = () => {};
const heard = (source: string, message: string) => {
  if (message.includes('не пересказан')) failures.push(message);
  console.error(`${source}: ${message}`);
};
const app = new App(
  {
    ...{ mode: 'test', dataDir, model: spec },
    users: { people: data ? [] : HARD_PEOPLE },
  },
  {
    clock: () => now,
    logger: { debug: quiet, info: quiet, warn: heard, error: heard },
  },
);
const hardIds = data ? undefined : await seedHard(app, (at) => (now = at));
await app.checkData();

const system = Caller.fromJSON({
  ...{ kind: 'system', from: { kind: 'app', module: 'probe', name: 'real' } },
});
async function read<D extends AnyUseCaseDef>(
  module: string,
  { name }: D,
  input: InputOf<D>,
): Promise<OutputOf<D>> {
  const trace = Trace.fromRequest({ requestId: crypto.randomUUID() });
  const command = { uc: name, input };
  const res = await app.dispatchByName<D>(module, command, system, trace);
  if (!res.ok)
    throw new Error(`${module}.${name}: ${JSON.stringify(res.error)}`);
  return res.value;
}
/**
 * Только итог дня. `runJobs` позвал бы и разбор сессий — на копии он ушёл бы к
 * модели с чужим делом; другого входа к одному заданию у приложения нет.
 */
const collect = async () => {
  const [def, trace] = [
    CollectDaySummariesJobDef,
    Trace.forJob(CollectDaySummariesJobDef),
  ];
  const { api } = app as unknown as { api: Pick<ApiApp<AppUser>, 'runJob'> };
  const res = await api.runJob(ReportsModuleDef, def, trace);
  if (!res.ok) throw new Error(`Задание не прошло: ${res.error.code}`);
};

const reportsDb = join(dataDir, 'reports.db');
const days = new CompanyDaySqliteRepo(reportsDb);
const summaries = new DaySummarySqliteRepo(reportsDb);
const polises = await read('polis', ListPolisesUcDef, {});
const all = polises.filter(({ kind }) => kind === 'company');
const chosen = all.filter(
  ({ polisId, name }) =>
    !said.company || [polisId, name].includes(said.company),
);
if (chosen.length === 0) stop('Такой компании в этом каталоге нет');

// Итоги, собранные раньше, задание не переделывает: убираем их из своей копии.
await summaries.findByIds([]);
if (existsSync(reportsDb)) {
  const db = new Database(reportsDb);
  db.run('DELETE FROM daySummary');
  db.close();
}

/** Собирать с этого мига; названный компанией час остаётся. */
async function startFrom(companyId: string, from: number): Promise<void> {
  const day = await days.findById(companyId);
  if (!day) return;
  day.finish(now);
  day.startFrom(from, now);
  await days.save(day);
}

// Дни новых компаний заводит само задание; прочим собирать ещё рано.
for (const { polisId } of all) await startFrom(polisId, now + 48 * HOUR);
await collect();

type Stored = Awaited<ReturnType<typeof summaries.findByPolis>>[number];
type Entry = OutputOf<typeof ListSummaryEntriesUcDef>['entered'][number];
type Collected = {
  readonly summary: ReturnType<Stored['snapshot']>;
  readonly place: Place;
  readonly tree: PlaceTree;
};
const zoneOf = ({ summary }: Collected) => summary.timeZone;
const who = (id: string) => `человек ${id.slice(0, 8)}`;
const whereOf = (tree: PlaceTree, place: Place) =>
  [place, ...tree.above(place)]
    .toReversed()
    .map(({ name }) => name)
    .join(' / ');

/** Запись, какой её отдаёт сервис: слова нынешние. */
function entryText(entry: Entry, zone: string): string {
  const { kind, at, person, app, polis, goal, task, work, words } = entry;
  const head = [
    ...[clockAt(at, zone), kind, goal?.name ?? polis.name, work?.topic],
    person ? who(person.personId) : app && `приложение ${app}`,
  ];
  const told = words?.people ?? [];
  return [
    `**${head.filter(Boolean).join(' · ')}** \`${entry.id.slice(0, 8)}\``,
    ...(task ? [`Поручение: ${task.text}`] : []),
    ...(words ? [words.text] : []),
    ...told.map(({ person, text }) => `- ${who(person.personId)}: ${text}`),
    ...(work?.blocker ? [`Мешало: ${work.blocker}`] : []),
  ].join('\n\n');
}

/** Известная ошибка трудного дня: ловушки знают места по именам hard.ts. */
function caughtIn({ summary, place }: Collected): string[] {
  const id = hardIds?.get(placeIdOf(place));
  if (!id) return [];
  const { kind, name } = place;
  const { text, people, blockers } = summary.words;
  const about = { id, kind, name };
  const told = {
    ...({ place: about, text, people, made: 'model', entered: [] } as const),
    blockers: blockers.map((b) => ({ ...b, placeId: placeIdOf(b) })),
  };
  return traps.filter((t) => t.isCaught(told)).map(({ what }) => what);
}

/** Итог целиком и всё, чем его проверить: базу судья не открывает. */
async function pageOf(one: Collected): Promise<string> {
  const { summary, place, tree } = one;
  const { words, made, alone, standing, day, from, to, uuid } = summary;
  const input = { summaryId: uuid };
  const { entered, missed } = await read(
    ...(['reports', ListSummaryEntriesUcDef, input] as const),
  );
  const zone = zoneOf(one);
  const outer = tree.above(place)[0];
  const nested = place.kind === 'goal' && outer?.kind === 'goal';
  const count = standing && [
    standing.due && `срок ${standing.due}`,
    standing.total !== undefined &&
      `принято ${standing.accepted ?? 0}, выполнено приложением ${standing.done ?? 0}, всего ${standing.total}`,
  ];
  const blockers = words.blockers.map((b) => {
    const { topic, text, at, maybeCleared } = b;
    const head = [tree.nameOf(b), topic, clockAt(at, zone)];
    const proof = entered.find(({ id }) => id === maybeCleared?.id);
    return [
      `- (${head.filter(Boolean).join(' · ')}) ${text}`,
      ...(maybeCleared
        ? [
            `  - maybeCleared: да ← \`${maybeCleared.id.slice(0, 8)}\` ${proof ? `${clockAt(proof.at, zone)}: ${proof.words?.text ?? proof.task?.text ?? ''}` : 'записи среди вошедших нет'}`,
          ]
        : []),
    ].join('\n');
  });
  return [
    `# ${place.name}`,
    [
      `- место: ${whereOf(tree, place)}`,
      `- уровень: ${place.kind}${nested ? ', вложенная цель' : ''}`,
      `- день: ${day}, с ${clockAt(from, zone)} до ${clockAt(to, zone)} ${zone}`,
      `- made: ${made}${alone ? ', без полисов внутри' : ''}`,
      `- standing: ${count?.filter(Boolean).join('; ') || 'нет'}`,
      ...(place.result ? [`- обещанный результат: ${place.result}`] : []),
    ].join('\n'),
    ...['## Текст', words.text],
    '## Люди',
    words.people
      .map((p) => `- ${who(p.personId)}: ${p.text ?? 'весь итог'}`)
      .join('\n') || 'нет',
    ...['## Помехи', blockers.join('\n') || 'нет'],
    `## Вошедшие записи: ${entered.length}`,
    ...entered.map((entry) => entryText(entry, zone)),
    ...(missed.length > 0 ? [`## Не вошли: ${missed.length}`] : []),
    ...missed.map((entry) => entryText(entry, zone)),
  ].join('\n\n');
}

const log: string[] = [];
const tell = (line: string) => {
  log.push(line);
  console.log(line);
};
const fileName = (name: string) => name.replace(/[/\\\p{Cc}]+/gu, '-');

/** Каждый итог дня — своим файлом, сверху вниз. */
async function save(company: Polis, day: string): Promise<number> {
  const inside = polisesOf(company, polises);
  const polisIds = inside.map(({ polisId }) => polisId);
  const deals = await read('projects', ListDealsUcDef, { polisIds });
  const tree = new PlaceTree(placesOf(inside, deals));
  const byDay = polisIds.map((id) => summaries.findByPolis(id, day, day));
  const found = (await Promise.all(byDay)).flat();
  const byPlace = new Map(found.map((ar) => [placeIdOf(ar.place), ar]));
  const [root] = tree.places;
  const collected = (root ? tree.within(root) : []).flatMap((place) => {
    const ar = byPlace.get(placeIdOf(place));
    return ar ? [{ summary: ar.snapshot(), place, tree }] : [];
  });
  const dir = join(out, fileName(company.name), day);
  if (collected.length > 0) mkdirSync(dir, { recursive: true });
  for (const [i, one] of collected.entries()) {
    const { kind, name } = one.place;
    const number = String(i + 1).padStart(2, '0');
    const file = `${number} ${kind} ${fileName(name).slice(0, 60)}.md`;
    writeFileSync(join(dir, file), `${await pageOf(one)}\n`);
    // Судье в итог не пишем: он судит по записям сам.
    for (const what of caughtIn(one)) tell(`ЛОВУШКА, ${name}: ${what}`);
  }
  return collected.length;
}

/** Итоги дня: как в сервисе — прогон раз в час, на четвёртом — перечень. */
async function collectDay(companyId: string, to: number): Promise<number> {
  for (let hour = 0; hour <= 3; hour++) {
    now = to + MINUTE + hour * HOUR;
    await collect();
    const day = await days.findById(companyId);
    if (day && !day.isStarted && day.upTo === to) return hour + 1;
  }
  throw new Error('День не собран и за четыре прогона');
}

const total = () => {
  const sum = (pick: (call: Call) => number) =>
    calls.reduce((all, call) => all + pick(call), 0);
  const thinking = effort || 'low, как в сервисе';
  return [
    `Модель: ${said.live ? `${spec.name}, рассуждение: ${thinking}` : 'поддельная, токены — прикидка'}`,
    `Вызовов ${calls.length}, неудач ${failures.length}, самый долгий ответ ${seconds(Math.max(0, ...calls.map(({ ms }) => ms)))}`,
    `Токенов: вход ${sum((c) => c.input)} (из кеша ${sum((c) => c.cached)}), выход ${sum((c) => c.output)}`,
    ...failures.map((why) => `- ${why}`),
  ].join('\n');
};

mkdirSync(out, { recursive: true });
for (const company of chosen) {
  const { polisId, name } = company;
  const time = await read('reports', GetSummaryTimeUcDef, { polisId });
  const { hour, timeZone } = time;
  /** Конец дня: час до полудня — уже назавтра. */
  const endOf = (day: string) => {
    const shift = { days: hour < 12 ? 1 : 0 };
    const date = Temporal.PlainDate.from(day).add(shift).toString();
    return momentOf(date, hour, timeZone);
  };
  const last = endOf(lastDay);
  let to = endOf(firstDay);
  // Остальным собирать рано: их час — после всех дней пробы.
  for (const other of all) await startFrom(other.polisId, last + 48 * HOUR);
  await startFrom(polisId, lastBoundary(to - 1, time));
  for (let day = firstDay; to <= last; to = nextBoundary(to, time)) {
    const [before, started] = [calls.length, performance.now()];
    const runs = await collectDay(polisId, to);
    const count = await save(company, day);
    tell(
      `${name}, ${day}: итогов ${count}, вызовов ${calls.length - before}, прогонов ${runs}, ${seconds(performance.now() - started)}`,
    );
    writeFileSync(join(out, 'счёт.md'), `${log.join('\n')}\n\n${total()}\n`);
    day = Temporal.PlainDate.from(day).add({ days: 1 }).toString();
  }
}
// Из собранных дней складывает неделю её проба: второй раз модель не зовём.
const kept = new Database(reportsDb);
kept.run('VACUUM INTO ?', [join(out, 'reports.db')]);
kept.close();
console.log(total());
