import { Database } from 'bun:sqlite';
import { beforeEach, describe, expect, it } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Caller,
  GuestCaller,
  type Identified,
  SystemCaller,
  Trace,
  UserCaller,
} from 'dmg-core';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from './app';

// Отчёты — приложение целиком, данные на диске. Каждый шаг — новое приложение,
// как новый процесс.

const dir = useTempDir('app-reports-');
const T0 = Date.UTC(2027, 0, 11);
const [LEADER, VERA] = [testUuid('nurbolat'), testUuid('vera')];
const people = [
  person({ uuid: LEADER, name: 'Нурболат', telegramId: 1001 }),
  person({ uuid: VERA, name: 'Вера', telegramId: 1002 }),
];
const channel = { name: 'open-school' };
const school = new SystemCaller<Identified>({
  ...{ module: 'lessons', kind: 'job', name: 'sync' },
});
const leader = new UserCaller<Identified>({ uuid: LEADER });
const vera = new UserCaller<Identified>({ uuid: VERA });

const send = (path: string, input: object, caller: Caller<Identified>) => {
  const [module = '', uc = ''] = path.split('.');
  const trace = Trace.fromRequest({ requestId: crypto.randomUUID(), channel });
  return new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => T0 },
  ).dispatchByName(module, { uc, input }, caller as never, trace);
};
const act = async <T = object>(
  path: string,
  input: object,
  caller: Caller<Identified> = school,
) => expectOk(await send(path, input, caller)) as T;

/** Файлы каталога данных, где лежит этот текст, — все, и журнал операций. */
const keeping = (text: string) =>
  readdirSync(dir().path, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => readFileSync(path).includes(text))
    .map((path) => path.slice(dir().path.length + 1));

/** Состояния отчётов без сжатия: в файле базы слов так не увидеть. */
const unpacked = (table = 'report') => {
  const db = new Database(dir().file('reports.db'), { readonly: true });
  const rows = db
    .query<{ state: Uint8Array<ArrayBuffer> }, []>(`SELECT state FROM ${table}`)
    .all();
  db.close();
  return rows
    .map(({ state }) => Buffer.from(Bun.zstdDecompressSync(state)).toString())
    .join('\n');
};

let polisId: string;
beforeEach(async () => {
  const basis = 'Набор';
  const company = { name: 'open-school', leaderId: LEADER, basis };
  const made = await act<{ polisId: string }>(
    ...(['polis.registerPolis', company, leader] as const),
  );
  polisId = testUuid('flow');
  const place = { parentId: made.polisId, kind: 'project', leaderId: LEADER };
  const flow = { ...place, polisId, name: 'Поток', ownerApp: channel.name };
  await act('polis.foundPolis', { ...flow, basis }, leader);
  const member = { polisId, personId: VERA, voice: false, basis };
  await act('polis.acceptMember', member, leader);
});

describe('App: отчёты', () => {
  it('записали, исправили, стёрли — слов и минут нет ни в одном файле, и в oplog/', async () => {
    const words = ['Начали', 'Макет', 'Приняли', 'Вёрстка', 'Лишнее', 'Своё'];
    const [first, line, second, other, denied, own] = words as [
      ...[string, string, string, string, string, string],
    ];
    // Приметные: в метках времени, id и версиях таких чисел не встретится.
    const [timed, retimed, tooMany] = [918_273, 827_364, 7_364_518_209];
    const secrets = [...words, ...[timed, retimed, tooMany].map(String)];
    const [reportId, mineId] = [testUuid('report'), testUuid('mine')];
    const at = { polisId, day: '2027-01-11' };
    const about = (text: string) => [{ personId: VERA, text }];
    expect(existsSync(dir().file('reports.db'))).toBe(false);

    const told = { text: first, people: about(line), minutes: timed };
    const summary = { reportId, ...at, ...told };
    const recorded = await act('reports.recordAppReport', summary);
    expect(recorded).toEqual({ recorded: true });
    const fixed = { text: second, people: about(other), minutes: retimed };
    const revised = { reportId, ...fixed };
    await act('reports.reviseReport', revised);
    const mine = { reportId: mineId, ...at, text: own };
    await act('reports.writeReport', mine, vera);
    // Отказы тоже идут в журнал: слов нет и там.
    const alien = { reportId, text: denied, people: about(denied) };
    const refused = await send('reports.reviseReport', alien, leader);
    expectErr(refused, 'ACCESS_DENIED');
    const text = denied.repeat(1000);
    const long = { ...alien, text, minutes: tooMany };
    const res = await send('reports.reviseReport', long, school);
    expectErr(res, 'INPUT_VALIDATION');

    // Пока не стёрты — лежат в базе отчётов, сжатыми.
    const before = unpacked();
    const missing = secrets.filter((text) => !before.includes(text));
    expect(missing).toEqual([denied, String(tooMany)]);
    expect(secrets.flatMap(keeping)).toEqual([]);
    // Журнал операций пишется: иначе искать в нём было бы нечего.
    expect(keeping('reviseReport')).toEqual(['oplog/2027-01-11.jsonl']);

    await act('reports.eraseReport', { reportId });
    await act('reports.eraseReport', { reportId: mineId }, vera);
    const after = unpacked();
    expect(secrets.filter((text) => after.includes(text))).toEqual([]);
    expect(secrets.flatMap(keeping)).toEqual([]);
    expect(after.match(/"erasedAt":/g)).toHaveLength(2);
    // В истории отчёта нет: событий он не оставляет.
    expect(keeping(reportId).toSorted()).toEqual([
      ...['oplog/2027-01-11.jsonl', 'reports.db'],
    ]);
  });
});

describe('App: присланная неделя', () => {
  it('записали, исправили, стёрли — слов нет ни в одном файле; стёртую не вернуть', async () => {
    const [first, second] = ['Неделя началась', 'Неделю закрыли'];
    const reportId = testUuid('week');
    const days = { from: '2027-01-04', to: '2027-01-10' };
    const week = { reportId, polisId, ...days, text: first };
    const record = () => send('reports.recordAppWeek', week, school);
    expect(expectOk(await record())).toEqual({ recorded: true });
    expect(expectOk(await record())).toEqual({ recorded: false });
    const day = { reportId, polisId, day: '2027-01-10', text: first };
    const taken = await send('reports.recordAppReport', day, school);
    expectErr(taken, 'REPORT_ID_TAKEN');
    await act('reports.reviseReport', { reportId, text: second });
    const refused = await send('reports.eraseReport', { reportId }, leader);
    expectErr(refused, 'ACCESS_DENIED');
    for (const text of [first, second]) {
      expect(unpacked('weekReport')).toContain(text);
    }

    await act('reports.eraseReport', { reportId });
    expect(unpacked('weekReport')).toContain('erasedAt');
    for (const text of [first, second]) {
      expect(unpacked('weekReport')).not.toContain(text);
      expect(keeping(text)).toEqual([]);
    }
    expectErr(await record(), 'REPORT_ERASED');
    expect(keeping(reportId).toSorted()).toEqual([
      ...['oplog/2027-01-11.jsonl', 'reports.db'],
    ]);
  });
});

describe('App: дни до появления полиса', () => {
  it('О104: отчёт за июнь к полису и к цели, заведённым в январе, принят, с минутами', async () => {
    const goalId = testUuid('goal');
    const goal = { projectId: goalId, polisId, name: 'Урок', result: 'Сдан' };
    await act('projects.createProject', { ...goal, managerId: LEADER }, leader);
    const day = '2026-06-02';
    const said = { polisId, day, text: 'Занимались двое', minutes: 120 };
    const reports = [
      { reportId: testUuid('flow-june'), ...said },
      { reportId: testUuid('goal-june'), ...said, goalId },
    ];
    for (const report of reports) {
      const res = await act('reports.recordAppReport', report);
      expect(res).toEqual({ recorded: true });
    }
    const asked = { polisId, from: day, to: day, timeZone: 'Asia/Oral' };
    const { entries } = await act<{ entries: object[] }>(
      ...(['reports.listReports', asked, new GuestCaller()] as const),
    );
    expect(entries).toHaveLength(2);
    for (const entry of entries) {
      expect(entry).toMatchObject({ day, words: { minutes: 120 } });
    }
  });
});

describe('App: час итога дня', () => {
  it('назвал руководитель — после перезапуска читает гость, по проекту внутри; в истории его нет', async () => {
    const guest = new GuestCaller();
    const ask = () =>
      act<Record<string, unknown> & { company: { polisId: string } }>(
        ...(['reports.getSummaryTime', { polisId }, guest] as const),
      );
    const { company, ...before } = await ask();
    expect(before).toEqual({
      ...{ hour: 5, timeZone: 'Asia/Oral' },
      next: Date.parse('2027-01-12T05:00+05:00'),
    });
    const time = { hour: 19, timeZone: 'Asia/Almaty' };
    const input = { polisId: company.polisId, ...time };
    const denied = await send('reports.setSummaryTime', input, vera);
    expectErr(denied, 'ACCESS_DENIED');
    expect(await act('reports.setSummaryTime', input, leader)).toEqual({});
    expect(await ask()).toEqual({
      ...{ company, ...time, next: Date.parse('2027-01-11T19:00+05:00') },
      named: { by: { personId: LEADER, name: 'Нурболат' }, at: T0 },
    });
    expect(keeping('setSummaryTime')).toEqual(['oplog/2027-01-11.jsonl']);
  });
});

describe('App: расписание недели', () => {
  it('назвал руководитель — после перезапуска читает гость, по проекту внутри; в истории его нет', async () => {
    const guest = new GuestCaller();
    const ask = () =>
      act<Record<string, unknown> & { company: { polisId: string } }>(
        ...(['reports.getWeekTime', { polisId }, guest] as const),
      );
    const { company, ...before } = await ask();
    // Сейчас утро понедельника: прошлую неделю сложат в 9:00.
    expect(before).toEqual({
      ...{ weekday: 1, hour: 9, timeZone: 'Asia/Oral' },
      week: {
        ...{ from: '2027-01-04', to: '2027-01-10' },
        gatherAt: Date.parse('2027-01-11T09:00+05:00'),
      },
    });
    const time = { weekday: 5, hour: 9 };
    const input = { polisId: company.polisId, time };
    const denied = await send('reports.setWeekTime', input, vera);
    expectErr(denied, 'ACCESS_DENIED');
    const week = {
      ...{ from: '2027-01-04', to: '2027-01-07' },
      gatherAt: Date.parse('2027-01-08T09:00+05:00'),
    };
    expect(await act('reports.setWeekTime', input, leader)).toEqual({ week });
    expect(await ask()).toEqual({
      ...{ company, ...time, timeZone: 'Asia/Oral', week },
      named: { by: { personId: LEADER, name: 'Нурболат' }, at: T0 },
    });
    expect(keeping('setWeekTime')).toEqual(['oplog/2027-01-11.jsonl']);
  });
});
