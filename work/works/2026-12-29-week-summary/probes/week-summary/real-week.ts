import { Database } from 'bun:sqlite';
import {
  copyFileSync,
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
import {
  CompanyWeekSqliteRepo,
  DaySummarySqliteRepo,
  WeekSummarySqliteRepo,
} from '@polis/be-reports';
import { GetPolisUcDef, ListPolisesUcDef } from '@polis/domain/polis/contract';
import { ListDealsUcDef } from '@polis/domain/projects/contract';
import {
  CollectDaySummariesJobDef,
  GetSummaryTimeUcDef,
  ListWeeksUcDef,
  ReportsModuleDef,
  SetWeekTimeUcDef,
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
import { polisesOf } from '../../../../../backend/reports/src/day-summary/day-places';
import { App } from '../../../../../runners/assembly/src/index';
import {
  type Call,
  watchModel,
} from '../../../2026-12-28-reports/probes/day-summary/real-model';
import { momentOf } from '../../../2026-12-28-reports/probes/day-summary/window';

// Проба недели настоящим сервисом: его сборка, его задание, его хранилища; дни
// собрала проба дня (real.ts). Как запускать — contract-probe.md.

const { values: said } = parseArgs({
  options: {
    /** Копия данных. */
    data: { type: 'string' },
    /** Каталог, что оставила проба дня: в нём reports.db и дни файлами. */
    days: { type: 'string' },
    /** Последний день недели, ГГГГ-ММ-ДД; первый — шестью раньше. */
    to: { type: 'string' },
    out: { type: 'string' },
    live: { type: 'boolean', default: false },
  },
});
function stop(why: string): never {
  console.error(why);
  process.exit(2);
}
const { data, days, to, out } = said;
if (!data || !days || !to || !out) stop('Нужны --data, --days, --to и --out');
const realOf = (path: string): string =>
  existsSync(path)
    ? realpathSync(path)
    : join(realOf(dirname(path)), basename(path));
const inRepo = (path: string): boolean =>
  existsSync(join(path, 'runners/assembly/package.json')) ||
  (dirname(path) !== path && inRepo(dirname(path)));
if ([data, days, out].some((path) => inRepo(realOf(resolve(path)))))
  stop('Каталоги — вне репозитория: внутри слова людей');
if (existsSync(out) && readdirSync(out).length > 0) stop('--out не пуст');

const { MODEL_URL: url, MODEL_NAME: name, MODEL_KEY: key } = process.env;
const { live } = said;
if (live && !(url && name && key))
  stop('Для --live нужны MODEL_URL, MODEL_NAME, MODEL_KEY');
const spec =
  live && url && name && key
    ? { url, name, key }
    : { url: 'http://model.invalid', name: 'поддельная', key: '-' };
const calls: Call[] = [];
const failures: string[] = [];
watchModel({
  live: live ? { url: spec.url, effort: '' } : undefined,
  tell: () => undefined,
  onCall: (call) => calls.push(call),
});

const dataDir = mkdtempSync(join(tmpdir(), 'polis-week-'));
process.on('exit', () => rmSync(dataDir, { recursive: true, force: true }));
const isNeeded = (path: string) => basename(path) !== 'oplog';
cpSync(data, dataDir, { recursive: true, filter: isNeeded });
const reportsDb = join(dataDir, 'reports.db');
for (const tail of ['', '-wal', '-shm'])
  rmSync(reportsDb + tail, { force: true });
copyFileSync(join(days, 'reports.db'), reportsDb);

const HOUR = 3_600_000;
let now = Date.now();
const quiet = () => {};
const heard = (source: string, message: string) => {
  if (message.includes('не пересказан')) failures.push(message);
  console.error(`${source}: ${message}`);
};
const app = new App(
  { ...{ mode: 'test', dataDir, model: spec }, users: { people: [] } },
  {
    clock: () => now,
    logger: { debug: quiet, info: quiet, warn: heard, error: heard },
  },
);
await app.checkData();
const system = Caller.fromJSON({
  ...{ kind: 'system', from: { kind: 'app', module: 'probe', name: 'week' } },
});
async function read<D extends AnyUseCaseDef>(
  module: string,
  { name }: D,
  input: InputOf<D>,
  caller = system,
  from?: string,
): Promise<OutputOf<D>> {
  const channel = from === undefined ? {} : { channel: { name: from } };
  const trace = Trace.fromRequest({
    ...{ requestId: crypto.randomUUID(), ...channel },
  });
  const command = { uc: name, input };
  const res = await app.dispatchByName<D>(module, command, caller, trace);
  if (!res.ok)
    throw new Error(`${module}.${name}: ${JSON.stringify(res.error)}`);
  return res.value;
}
/** Одно задание: прочие ушли бы к модели с чужим делом. */
const collect = async () => {
  const trace = Trace.forJob(CollectDaySummariesJobDef);
  const { api } = app as unknown as { api: Pick<ApiApp<AppUser>, 'runJob'> };
  const res = await api.runJob(
    ...([ReportsModuleDef, CollectDaySummariesJobDef, trace] as const),
  );
  if (!res.ok) throw new Error(`Задание не прошло: ${res.error.code}`);
};

const daysAfter = (day: string, count: number) =>
  Temporal.PlainDate.from(day).add({ days: count }).toString();
const from = daysAfter(to, -6);
const weekdayOf = (day: string) => Temporal.PlainDate.from(day).dayOfWeek;
const weeks = new CompanyWeekSqliteRepo(reportsDb);
const summaries = new DaySummarySqliteRepo(reportsDb);
const stored = new WeekSummarySqliteRepo(reportsDb);
const polises = await read('polis', ListPolisesUcDef, {});
const started = performance.now();
for (const { polisId, kind } of polises) {
  if (kind !== 'company') continue;
  const time = await read('reports', GetSummaryTimeUcDef, { polisId });
  const gatherAt = momentOf(daysAfter(to, 1), 9, time.timeZone) + 60_000;
  if (!(await weeks.findById(polisId))) {
    // Расписание названо в первый день недели: она кончится днём, до которого
    // дошла копия.
    now = momentOf(from, 10, time.timeZone);
    const weekday = weekdayOf(daysAfter(to, 1));
    const named = { polisId, time: { weekday, hour: 9 } };
    // Называет организатор, из приложения-хозяина: иначе откажут.
    const about = await read('polis', GetPolisUcDef, { polisId });
    const { members, ownerApp } = about;
    const chief = members.find((one) => one.organizerSince !== undefined);
    if (!chief) throw new Error('У компании нет организатора');
    const user = { uuid: chief.person.personId };
    const organizer = Caller.fromJSON({ kind: 'user', user });
    await read('reports', SetWeekTimeUcDef, named, organizer, ownerApp);
  }
  now = gatherAt;
}
// Как в сервисе: раз в час, на четвёртом прогоне — перечень.
for (let run = 0; run <= 3; run++, now += HOUR) await collect();

const fileName = (name: string) => name.replace(/[/\\\p{Cc}]+/gu, '-');
mkdirSync(out, { recursive: true });
const log: string[] = [];
for (const company of polises.filter(({ kind }) => kind === 'company')) {
  const inside = polisesOf(company, polises);
  const polisIds = inside.map(({ polisId }) => polisId);
  const deals = await read('projects', ListDealsUcDef, { polisIds });
  const nameOf = new Map([
    ...inside.map(({ polisId, name }) => [polisId, name] as const),
    ...deals.map(({ projectId, name }) => [projectId, name] as const),
  ]);
  const found = await stored.findByPolises(polisIds, from, to);
  const dir = join(out, fileName(company.name));
  const { polisId } = company;
  const view = await read('reports', ListWeeksUcDef, { polisId, from, to });
  if (view.weeks.every((week) => week.days.length === 0)) continue;
  mkdirSync(dir, { recursive: true });
  const save = (name: string, body: string) =>
    writeFileSync(join(dir, name), `${body}\n`);
  for (const [i, ar] of found.entries()) {
    const {
      words,
      made,
      standing,
      place,
      days: used,
    } = {
      ...ar.snapshot(),
      place: ar.place,
    };
    const { goalId, polisId } = place;
    const name = nameOf.get(goalId ?? polisId) ?? '';
    const material = await summaries.findByIds(used);
    const byDay = material.toSorted((a, b) => a.to - b.to);
    save(
      `${String(i + 1).padStart(2, '0')} ${goalId ? 'goal' : 'project'} ${fileName(name).slice(0, 60)}.md`,
      [
        `# ${name}`,
        `- неделя: ${from} — ${to}`,
        `- полис: ${nameOf.get(polisId) ?? ''}`,
        `- made: ${made}`,
        `- standing: ${JSON.stringify(standing ?? null)}`,
        ...['## Отчёт', words.text, '## Помехи'],
        ...words.blockers.map(
          (b) =>
            `- (${nameOf.get(b.goalId ?? b.polisId) ?? ''} · ${b.topic ?? ''} · ${b.day}) ${b.text}${b.maybeCleared ? `\n  - возможно, снята: ${JSON.stringify(b.maybeCleared)}` : ''}`,
        ),
        '## Итоги дней, из которых составлен',
        ...byDay.map((one) => `**${one.day}** ${one.details().text}`),
      ].join('\n\n'),
    );
  }
  save('listWeeks компании.json', JSON.stringify(view, null, 2));
  log.push(`${company.name}: отчётов ${found.length}`);
}
const sum = (pick: (call: Call) => number) =>
  calls.reduce((all, call) => all + pick(call), 0);
log.push(
  `Вызовов ${calls.length}, неудач ${failures.length}, самый долгий ${(Math.max(0, ...calls.map(({ ms }) => ms)) / 1000).toFixed(1)} с, всего ${((performance.now() - started) / 1000).toFixed(1)} с`,
  `Токенов: вход ${sum((c) => c.input)} (из кеша ${sum((c) => c.cached)}), выход ${sum((c) => c.output)}`,
);
writeFileSync(join(out, 'счёт.md'), `${log.join('\n')}\n`);
const kept = new Database(reportsDb);
kept.run('VACUUM INTO ?', [join(out, 'reports.db')]);
kept.close();
console.log(log.join('\n'));
