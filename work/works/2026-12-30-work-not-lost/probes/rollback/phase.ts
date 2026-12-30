// Одна версия сервиса на общих данных: прочесть, что оставила прошлая, и работать дальше. Запускает run.sh.
import { Database } from 'bun:sqlite';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  utimesSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { type Identified, SystemCaller, Trace, UserCaller } from 'dmg-core';
import { MemoryLogger, testUuid } from 'dmg-core/testing';
import { App } from '../../../../../runners/assembly/src/app';
import { PolisClient, run } from '../../../../../runners/client/src/main';
import { IntakeServer } from '../../../../../runners/service/src/intake-server';
import { ServiceEnv } from '../../../../../runners/service/src/service-env';

const [version = '', said = ''] = Bun.argv.slice(2);
const round = Number(said);
const { OUT: out = '', STUBS = '{}', APP_DATA_DIR: data = '' } = process.env;
const stubs = JSON.parse(STUBS) as Record<
  'people' | 'feed' | 'model' | 'control',
  string
>;
const [MINUTE, HOUR, DAY] = [60_000, 3_600_000, 86_400_000];
const [ANNA, OLEG] = [testUuid('anna'), testUuid('oleg')];
const [KEY, OWNER] = ['a'.repeat(43), 'u7-dev'];
const home = join(out, 'home');
const repo = join(home, 'dev/site');

type Kept = {
  clock: number;
  polisId: string;
  projectId: string;
  /** Проект, чьи итоги составляет его приложение. */
  markedId: string;
  /** Проект в настройке ноутбука. */
  address: string;
  /** Цели, задачи и отчёты по имени: чтения спрашивают каждую. */
  ids: Record<string, string>;
  /** Ответы прошлой версии на все чтения. */
  answers: Record<string, unknown>;
  /** Вести, что не ушли на шину. */
  waiting: string[];
};
const file = join(out, 'kept.json');
const kept: Kept = existsSync(file)
  ? JSON.parse(readFileSync(file, 'utf8'))
  : // Понедельник 11 января 2027, полдень по Asia/Oral.
    { clock: Date.UTC(2027, 0, 11, 7), ids: {}, answers: {}, waiting: [] };

let failed = 0;
const check = (what: string, isRight: boolean, saw?: unknown) => {
  console.log(`  ${isRight ? 'да ' : 'НЕТ'} ${what}`);
  if (isRight) return;
  failed += 1;
  console.log(JSON.stringify(saw, null, 1)?.slice(0, 3000));
};
const control = async (path: string) =>
  (await (await fetch(`${stubs.control}/${path}`)).json()) as unknown[];

const logger = new MemoryLogger();
const vars = new ServiceEnv({
  ...{ ...process.env, USERS_URL: stubs.people, FEED_URL: stubs.feed },
  ...{ MODEL_URL: stubs.model, MODEL_NAME: 'm', MODEL_KEY: 'k' },
  ...{ INTAKE_KEYS: `${KEY}:${ANNA}`, INTAKE_DEED_KEYS: KEY },
});
const app = new App(vars.toAppEnv(), { logger, clock: () => kept.clock });
const spec = vars.intake();
if (!spec) throw new Error('приёма нет');
const intake = IntakeServer.start(app, spec, logger);

const anna = new UserCaller<Identified>({ uuid: ANNA });
const alone = new SystemCaller<Identified>({
  module: 'desk',
  kind: 'job',
  name: 'read',
});
const send = (
  path: string,
  input: object,
  by: UserCaller<Identified> | SystemCaller<Identified> = anna,
) => {
  const [module = '', uc = ''] = path.split('.');
  const requestId = crypto.randomUUID();
  const trace = Trace.fromRequest({ requestId, channel: { name: OWNER } });
  return app.dispatchByName(module, { uc, input } as never, by as never, trace);
};
const act = async (path: string, input: object, by?: typeof alone) => {
  const res = await send(path, input, by);
  if (!res.ok) throw new Error(`${path}: ${JSON.stringify(res.error)}`);
  return res.value as Record<string, never>;
};
const config = () => ({
  url: intake.url,
  key: KEY,
  projects: { [repo]: kept.address },
});
/** Команда на ноутбуке — той же версии. */
const polis = async (...args: string[]) => {
  const at = join(home, '.config/polis-client/config.json');
  await Bun.write(at, JSON.stringify(config()));
  const lines: string[] = [];
  const code = await run(args, {
    ...{ home, cwd: repo, now: () => kept.clock, stdin: async () => '' },
    log: (line) => lines.push(line),
    fail: (line) => lines.push(line),
  });
  if (code !== 0) throw new Error(`${args.join(' ')}: ${lines.join('\n')}`);
  return (
    /^заведена: ([0-9a-f]{8})$/m.exec(lines.join('\n'))?.[1] ?? lines.join('\n')
  );
};

const session = join(home, '.claude/projects/-site/s-1.jsonl');
let rows = 0;
/** Реплика человека или работа помощника — строкой в файле сессии. */
const speak = (text: string, isWork = false) => {
  kept.clock += MINUTE;
  const input = { file_path: join(repo, 'a.ts') };
  const content = [
    { type: 'text', text },
    { type: 'tool_use', name: 'Edit', input },
  ];
  const row = isWork
    ? { type: 'assistant', message: { content } }
    : { type: 'user', origin: { kind: 'human' }, message: { content: text } };
  const about = { uuid: `${round}-${rows++}`, cwd: repo };
  mkdirSync(dirname(session), { recursive: true });
  const timestamp = new Date(kept.clock).toISOString();
  appendFileSync(
    session,
    `${JSON.stringify({ ...about, timestamp, ...row })}\n`,
  );
  utimesSync(session, kept.clock / 1000, kept.clock / 1000);
};
const passes = async (count: number) => {
  for (let i = 0; i < count; i++) {
    kept.clock += 5 * MINUTE;
    const lines: string[] = [];
    const client = { config: config(), home, now: () => kept.clock };
    await new PolisClient({
      ...client,
      log: (line) => lines.push(line),
    }).pass();
    const bad = lines.filter((line) => !line.startsWith('отдано'));
    check('проход клиента без ошибок', bad.length === 0, bad);
  }
};
const jobs = async () => {
  for (const [name, res] of Object.entries(await app.runJobs())) {
    const value = res?.ok
      ? (res.value as { failed?: number } | undefined)
      : undefined;
    if ((res && !res.ok) || value?.failed) check(`задание ${name}`, false, res);
  }
};
type Work = { startedAt: number };
const works = async () =>
  (await act(
    'labor.listWork',
    { projectId: kept.projectId },
    alone,
  )) as unknown as Work[];

/** Все чтения о месте; ответ — по имени и доводам. */
const readAll = async () => {
  const { polisId, projectId, ids } = kept;
  const span = { from: '2027-01-01', to: '2027-03-01' };
  const zone = { ...span, timeZone: 'Asia/Oral' };
  const hours = { from: Date.UTC(2027, 0, 1), to: Date.UTC(2027, 2, 1) };
  const asks: [string, object][] = [
    ['polis.listPolises', {}],
    ['polis.getPolis', { polisId }],
    ['polis.getParticipants', { polisId }],
    ['projects.listOpenProjects', {}],
    ['projects.listProjects', { polisId }],
    ['projects.listNestedGoals', { polisId }],
    ['projects.listAwaitingGoals', { polisId }],
    ['projects.listTasks', { polisId }],
    ['projects.getCurrent', { polisId }],
    ['projects.listPersonTasks', { personId: ANNA }],
    ['projects.listAuthoredTasks', { personId: ANNA }],
    ['projects.listAppTasks', { app: OWNER }],
    ['labor.listWork', { projectId }],
    ['labor.getProjectWork', { projectId, ...hours, nested: true }],
    ['reports.listReports', { polisId, ...zone, inside: true }],
    ['reports.listPersonReports', { personId: ANNA, ...zone }],
    ['reports.listDaySummaries', { polisId, ...span }],
    ['reports.listWeeks', { polisId, ...span }],
    ['reports.listWeeks', { goalId: projectId, ...span }],
    ['reports.getSummaryTime', { polisId }],
    ['reports.getWeekTime', { polisId }],
    ['reports.getReportingMark', { goalId: kept.markedId }],
    ['history.getHistory', { objectId: polisId }],
    ['traps.findTraps', { text: 'Ошибка: кабель' }],
    ...Object.entries(ids).flatMap(([name, id]): [string, object][] => [
      ['history.getHistory', { objectId: id }],
      name.startsWith('задача')
        ? ['projects.getTask', { taskId: id }]
        : ['projects.getProject', { projectId: id }],
    ]),
  ];
  const answers: Record<string, unknown> = {};
  const refused: string[] = [];
  for (const [path, input] of asks) {
    const res = await send(
      path,
      input,
      path.startsWith('traps') ? anna : alone,
    );
    const name = `${path} ${JSON.stringify(input)}`;
    if (res.ok) answers[name] = JSON.parse(JSON.stringify(res.value ?? null));
    else refused.push(`${name}: ${JSON.stringify(res.error)}`);
  }
  check(`чтений ${asks.length}, отказов нет`, refused.length === 0, refused);
  return answers;
};
const differ = (one: unknown, two: unknown, at = ''): string[] => {
  if (Object.is(one, two)) return [];
  const isDeep = [one, two].every(
    (it) => typeof it === 'object' && it !== null,
  );
  if (!isDeep)
    return [`${at}: ${JSON.stringify(one)} → ${JSON.stringify(two)}`];
  const [left = {}, right = {}] = [one, two] as Record<string, unknown>[];
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].flatMap((key) =>
    differ(left[key], right[key], `${at}/${key}`),
  );
};

/** Каждый вид файла и сколько в нём: пустой вид проверку бы не прошёл. */
const files = () =>
  Object.fromEntries(
    readdirSync(data, { recursive: true, withFileTypes: true })
      .filter((one) => one.isFile())
      .flatMap((one): [string, number][] => {
        const path = join(one.parentPath, one.name);
        const name = path.slice(data.length + 1);
        if (/-(wal|shm)$/.test(name)) return [];
        if (name === '.lock') return [];
        if (name.endsWith('.jsonl')) {
          const lines = readFileSync(path, 'utf8').split('\n').filter(Boolean);
          for (const line of lines) JSON.parse(line);
          return [[name, lines.length]];
        }
        if (!name.endsWith('.db')) {
          const all = JSON.parse(readFileSync(path, 'utf8'));
          return [[name, Object.keys(all).length]];
        }
        const db = new Database(path);
        const tables = db
          .query<{ name: string }, []>(
            "SELECT name FROM sqlite_master WHERE type = 'table'",
          )
          .all();
        const counts = tables.map(({ name: table }): [string, number] => {
          const row = db
            .query<{ n: number }, []>(`SELECT count(*) n FROM "${table}"`)
            .get();
          return [`${name} ${table}`, row?.n ?? 0];
        });
        db.close();
        return counts;
      }),
  );

console.log(`\n${round}. ${version}`);
if (round > 1) {
  await control('down/people');
  check('checkData', (await app.checkData()) === 1);
  const answers = await readAll();
  // Имён прежней версии новая не писала: их поле — единственная разница.
  const lines = differ(kept.answers, answers);
  const isKnown = (line: string) => /\/(names|formerNames)(\/|:)/.test(line);
  check(
    'ответы те же, люди — из копии: сервис людей молчит',
    lines.every(isKnown),
    lines.filter((line) => !isKnown(line)),
  );
  console.log(
    `      иначе только имена: ${lines.filter(isKnown).join('; ') || 'нет'}`,
  );
  await control('up/people');
}

const stopSending = app.startSending();
/** Вести своего файла: все и те, что ещё не ушли. */
const notices = (status = '%') => {
  const db = new Database(join(data, 'outgoing.db'));
  const rows = db
    .query<{ event_id: string }, [string]>(
      'SELECT event_id FROM dmg_event WHERE status LIKE ? ORDER BY seq',
    )
    .all(status);
  db.close();
  return rows.map(({ event_id }) => event_id);
};
/** Дошли ли до шины все эти вести, каждая по разу. */
const areHeard = async (ids: readonly string[]) => {
  const count = async () => {
    const heard = JSON.stringify(await control(''));
    return ids.map((id) => heard.split(`"eventId":"${id}"`).length - 1);
  };
  for (let i = 0; i < 100 && (await count()).includes(0); i++) {
    await Bun.sleep(50);
  }
  return (await count()).every((n) => n === 1);
};
if (round > 1) {
  const { waiting } = kept;
  const isHeard = waiting.length > 0 && (await areHeard(waiting));
  check(`вести прошлой версии ушли по разу: ${waiting.length}`, isHeard);
  // Прежняя прежних имён не знает: её настройку правят руками.
  const names = [`Студия ${round - 1}`, `Сайт ${round - 1}`];
  kept.address = version === 'before' ? names.join('/') : 'Студия/Сайт';
  const before = await works();
  await passes(5);
  await jobs();
  const after = await works();
  check(
    'начатый прошлой версией ход стал работой',
    after.length > before.length,
    [before, after],
  );
} else {
  const basis = 'так решили';
  const company = { name: 'Студия', leaderId: ANNA, basis, ownerApp: OWNER };
  const { polisId = '' } = await act('polis.registerPolis', company);
  await act('polis.addParticipant', { polisId, personId: OLEG });
  const plan = { polisId, name: 'Сайт', result: 'Работает', managerId: ANNA };
  const { projectId = '' } = await act('projects.createProject', plan);
  const other = { ...plan, name: 'Помеченный' };
  const { projectId: markedId = '' } = await act(
    'projects.createProject',
    other,
  );
  Object.assign(kept, { polisId, projectId, markedId });
  kept.address = 'Студия/Сайт';
  kept.ids.проект = projectId;
  mkdirSync(repo, { recursive: true });
  await passes(1);
  await act('reports.setSummaryTime', {
    polisId,
    hour: 5,
    timeZone: 'Asia/Oral',
  });
  await act('reports.setWeekTime', { polisId, time: { weekday: 1, hour: 9 } });
}

const { polisId, projectId } = kept;
// Имена меняет каждая версия; прежняя — и настройку.
const [company, site] = [`Студия ${round}`, `Сайт ${round}`];
await act('polis.renamePolis', { polisId, name: company });
await act('projects.changeProject', { projectId, name: site });
if (version === 'before') kept.address = `${company}/${site}`;

const goalNamed = async (name: string, ...words: string[]) => {
  const no = await polis('goal', 'add', name, '--result', 'Готово', ...words);
  await polis('goal', 'start', no);
  return no;
};
const SENT = ['--ready', 'Собрано', '--where', 'в теге'];
const taken = await goalNamed(`Принятая ${round}`);
const task = await polis('task', 'add', `Шаг ${round}`, '--in', taken);
await polis('task', 'done', task, '--words', 'Сделал');
await polis('goal', 'submit', taken, ...SENT);
await polis('goal', 'accept', taken, '--words', 'Годится');
await polis('task', 'add', `Открытый шаг ${round}`);
await act('projects.createTask', {
  polisId,
  text: `Анне ${round}`,
  assigneeId: ANNA,
});
for (const text of [`Ошибка ${round}: кабель`, `Сбой номер ${round}: антенна`])
  await polis(
    'trap',
    'add',
    text,
    '--symptom',
    `${text} ${crypto.randomUUID()}`,
    '--cause',
    'c',
    '--fix',
    'f',
    '--another',
  );
await act('reports.setReportingMark', {
  goalId: kept.markedId,
  mark: round === 2 ? 'sensitive' : 'auto',
});

const count = (await works()).length;
speak('Почини вход');
speak('Починил', true);
speak('Ещё раз');
await passes(6);
await jobs();
check('работа с ноутбука легла на проект', (await works()).length > count);
// Сутки — итог дня, неделя — отчёт за неё.
kept.clock += DAY;
await jobs();
// Отчёт приложения — за другой день: он заменил бы итог проекта.
const day = new Date(kept.clock).toISOString().slice(0, 10);
const about = { polisId, text: `Собрали ${round}` };
await act(
  'reports.recordAppReport',
  { ...about, reportId: crypto.randomUUID(), day },
  alone,
);
for (let i = 0; i < 6; i++) {
  kept.clock += DAY;
  await jobs();
}
kept.clock += HOUR;
await jobs();
const until = new Date(kept.clock - 7 * DAY);
const from = new Date(until.getTime() - 6 * DAY);
const days = {
  from: from.toISOString().slice(0, 10),
  to: until.toISOString().slice(0, 10),
};
await act(
  'reports.recordAppWeek',
  { ...about, reportId: crypto.randomUUID(), ...days },
  alone,
);

// Оставить следующей начатое: ход без конца и весть, что не ушла.
const sent = notices();
check(`вести ушли по разу: ${sent.length}`, await areHeard(sent));
await control('down/feed');
await polis('goal', 'submit', await goalNamed(`Ждущая ${round}`), ...SENT);
await polis(
  'goal',
  'cancel',
  await goalNamed(`Отменённая ${round}`),
  '--why',
  'Не нужна',
);
speak('Почини выход');
speak('Починил выход', true);
await passes(1);
await stopSending?.();
await control('up/feed');
kept.waiting = notices().filter((id) => !sent.includes(id));
const isWaiting =
  JSON.stringify(notices('new')) === JSON.stringify(kept.waiting);
check(
  `осталось ждать: ${kept.waiting.length}`,
  isWaiting && kept.waiting.length > 0,
  notices('new'),
);

type Named = { projectId: string; name: string };
type Errand = { taskId: string; text: string };
const goals = (await act(
  'projects.listNestedGoals',
  { polisId },
  alone,
)) as unknown as Named[];
for (const one of goals) kept.ids[one.name] = one.projectId;
const tasks = (await act(
  'projects.listTasks',
  { polisId },
  alone,
)) as unknown as Errand[];
for (const one of tasks) kept.ids[`задача ${one.text}`] = one.taskId;
kept.answers = await readAll();
const saw = Object.entries(files());
const [diary, stored] = [true, false].map((isDiary) =>
  saw.filter(([name]) => name.startsWith('oplog/') === isDiary),
) as [typeof saw, typeof saw];
console.log(`      ${stored.map((one) => one.join(': ')).join('; ')}`);
const lines = diary.reduce((sum, [, n]) => sum + n, 0);
console.log(`      журнал операций: дней ${diary.length}, строк ${lines}`);
const empty = saw.filter(([, n]) => n === 0);
check(
  `видов файлов и таблиц ${stored.length}, пустых нет`,
  empty.length === 0,
  empty,
);
const errors = logger.records.filter(({ level }) => level === 'error');
check('в логе сервиса ошибок нет', errors.length === 0, errors);
await intake.stop();
await Bun.write(file, JSON.stringify(kept));
console.log(failed === 0 ? '  всё сошлось' : `  не сошлось: ${failed}`);
process.exit(failed === 0 ? 0 : 1);
