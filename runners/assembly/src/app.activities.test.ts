import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Caller,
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

// Мероприятия в приложении целиком: своя база, журнал без слов и людей.
// Каждый шаг — новое приложение, как новый процесс.

const dir = useTempDir('app-activities-');
const [LEADER, VERA, MARK] = [
  testUuid('nurbolat'),
  testUuid('vera'),
  testUuid('mark'),
];
const SCHOOL = 'open-school';
const [ACTIVITY, GOAL] = [testUuid('activity'), testUuid('goal')];
const people = [
  person({ uuid: LEADER, name: 'Руководитель', telegramId: 1001 }),
];
const alone = new SystemCaller<Identified>({
  ...{ module: 'reviews', kind: 'job', name: 'sync' },
});

const open = () =>
  new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger() },
  );
const send = (path: string, input: object, by: Caller<Identified> = alone) => {
  const [module = '', uc = ''] = path.split('.');
  const channel = { name: SCHOOL };
  const trace = Trace.fromRequest({ requestId: crypto.randomUUID(), channel });
  return open().dispatchByName(module, { uc, input }, by, trace);
};
const act = async (path: string, input: object, by?: Caller<Identified>) =>
  expectOk(await send(path, input, by));

const as = { code: 'peer', label: 'прошёл шаг' };
const review = {
  ...{ activityId: ACTIVITY, about: { kind: 'project', id: GOAL } },
  ...{ kind: 'review', title: 'Посмотри форму' },
};

/** Полис школы и цель. */
async function founded(): Promise<void> {
  const about = { name: 'Школа', leaderId: LEADER, basis: 'так решили' };
  const own = { ...about, ownerApp: SCHOOL };
  const leader = new UserCaller<Identified>({ uuid: LEADER });
  const made = await act('polis.registerPolis', own, leader);
  const { polisId } = made as { polisId: string };
  const goal = { projectId: GOAL, polisId, name: 'Магазин', result: 'Есть' };
  await act('projects.createProject', { ...goal, managerId: LEADER });
}

/** Файлы каталога данных со словами внутри. */
const filesWith = (text: string) =>
  readdirSync(dir().path, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map(({ parentPath, name }) => join(parentPath, name))
    .filter((path) => readFileSync(path).includes(text))
    .map((path) => path.slice(dir().path.length + 1));

describe('App: мероприятия', () => {
  it('база — при запуске, до первого мероприятия; повторный её не трогает', async () => {
    const file = dir().file('activities.db');
    const app = open();
    expect(existsSync(file)).toBe(false);
    await app.openData();
    expect(existsSync(file)).toBe(true);
    await founded();
    await act('activities.openActivity', review);
    await open().openData();
    const db = new Database(file, { readonly: true });
    expect(db.query('SELECT uuid FROM activity').all()).toEqual([
      { uuid: ACTIVITY },
    ]);
    db.close();
  });

  it('слова, ответы и люди — только в базе: ни в журнале, ни в прошлом, и в отказах', async () => {
    await founded();
    const [text, answer, reason] = [
      'Слово-о-коде',
      'Слово-ответ',
      'Слово-конец',
    ];
    const role = { code: 'peer', label: 'Слово-роль' };
    const said = { ...review, text, people: [{ personId: VERA, as: role }] };
    await act('activities.openActivity', said);
    const one = { activityId: ACTIVITY };
    const mark = { ...one, personId: MARK, state: 'done' };
    const refused = await send('activities.markActivity', mark);
    expect(expectErr(refused, 'ACTIVITY_ROLE_NEEDED').payload).toEqual({
      personId: MARK,
    });
    const invite = { ...one, people: [{ personId: MARK, as }] };
    await act('activities.inviteToActivity', invite);
    const answered = { ...mark, answer: { code: 'fix', label: answer } };
    await act('activities.markActivity', answered);
    // Ответ не с «сделал» — отказ на входе, и он слов не выдаёт.
    const wrong = { ...answered, state: 'taken' };
    expectErr(await send('activities.markActivity', wrong), 'INPUT_VALIDATION');
    const [edited, late] = ['Слово-правка', 'Слово-поздно'];
    await act('activities.editActivity', { ...one, text: edited });
    const listed = { personIds: [MARK], states: ['done'] };
    await act('activities.listActivities', listed);
    const counted = { personIds: [VERA, MARK] };
    const lines = JSON.stringify(
      await act('activities.countActivities', counted),
    );
    for (const seen of [VERA, MARK, role.label]) expect(lines).toContain(seen);
    const end = { ...one, outcome: 'done', reason };
    await act('activities.closeActivity', end);
    const again = await send('activities.editActivity', { ...one, text: late });
    expectErr(again, 'ACTIVITY_CLOSED');
    expect(filesWith(late)).toEqual([]);
    const read = JSON.stringify(await act('activities.getActivity', one));
    const words = [text, edited, role.label, answer, reason];
    for (const hidden of [...words, VERA, MARK]) {
      expect(read).toContain(hidden);
      expect(filesWith(hidden)).toEqual(['activities.db']);
    }
    // Марка отметило приложение: он говорит о себе сам, и после конца. Кто
    // вызвал, журнал помнит у любой команды, а слов в нём по-прежнему нет.
    const marked = new UserCaller<Identified>({ uuid: MARK });
    expect(await act('activities.sayAbsent', one, marked)).toEqual({
      changed: true,
    });
    for (const hidden of [...words, VERA]) {
      expect(filesWith(hidden)).toEqual(['activities.db']);
    }
    // Сами вызовы журнал помнит: искали там, где есть что искать.
    const [log] = filesWith('markActivity');
    expect(log).toStartWith('oplog');
    // «История» и вести о мероприятиях не знают ничего.
    expect(
      filesWith(ACTIVITY).filter((name) => name !== 'activities.db'),
    ).toEqual([log] as never);
  });
});
