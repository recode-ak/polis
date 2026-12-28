import { beforeEach, describe, expect, it } from 'bun:test';
import { type Identified, SystemCaller, Trace, UserCaller } from 'dmg-core';
import {
  AwaitingBus,
  expectOk,
  MemoryLogger,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from './app';

// В10 вложенных целей: цель без вложенных отвечает школе так же, как у
// v0.18.0. Ответы записаны до первой правки — целиком, чтобы новое поле тоже
// было видно. Упал — прежнее поведение сменилось: это решают со школой, а не
// правкой ожидания.

const dir = useTempDir('app-goals-as-before-');
const OWNER = 'open-school';
const NOW = Date.UTC(2027, 0, 10, 9);
const [LEADER, STUDENT] = [testUuid('nurbolat'), testUuid('ermek')];
const people = [
  person({ uuid: LEADER, name: 'Нурболат', telegramId: 1001 }),
  person({ uuid: STUDENT, name: 'Ермек', telegramId: 1002 }),
];
const nobody = new SystemCaller<Identified>({
  ...{ module: 'lessons', kind: 'job', name: 'import' },
});
const send = (path: string, input: object, by?: string) => {
  const [module = '', uc = ''] = path.split('.');
  return new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => NOW },
  ).dispatchByName(
    module,
    { uc, input },
    by === undefined ? nobody : new UserCaller({ uuid: by }),
    Trace.fromRequest({
      ...{ requestId: crypto.randomUUID(), channel: { name: OWNER } },
    }),
  );
};
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
/** Ответ как у приложения: значение или код с данными, без слов описания. */
const ask = async (uc: string, input: object) => {
  const res = await send(`projects.${uc}`, input);
  if (res.ok) return plain(res.value);
  const { code, kind, payload } = plain(res.error);
  return { code, kind, payload };
};

const GOAL = testUuid('goal');
const KIND = 'study.lesson';
let polisId: string;
beforeEach(async () => {
  const made = { name: 'Поток 8', leaderId: LEADER, ownerApp: OWNER };
  const input = { ...made, basis: 'учим' };
  const opened = expectOk(await send('polis.registerPolis', input, LEADER));
  ({ polisId } = opened as { polisId: string });
});

const goal = (more: object = {}) => ({
  ...{ projectId: GOAL, polisId, name: 'Сайт — Ермек', result: 'Работает' },
  ...{ managerId: LEADER, ...more },
});
const lesson = (key: string) => ({
  ...{ key, text: `Урок ${key}`, refs: { lesson: key } },
  ...{ personIds: [STUDENT], polisId, goalId: GOAL },
});
const open = (key: string) =>
  ask('openAppTask', { kind: KIND, ...lesson(key) });
const close = (key: string) =>
  ask('closeAppTask', { kind: KIND, key, outcome: 'done' });
const sync = (...keys: string[]) =>
  ask('syncAppTasks', { kind: KIND, items: keys.map(lesson) });
const complete = (projectId = GOAL) =>
  ask('completeProject', { projectId, words: 'Сдан' });
const stop = (projectId = GOAL) =>
  ask('stopProject', { projectId, reason: 'Ушёл с курса' });

const progress = {
  ...{ accepted: 0, total: 0, submitted: 0, started: 0 },
  ...{ addedAfterStart: 0, removed: 0, split: 0, dueMoves: 0 },
};
/** Строка `listProjects`: открытая цель, если не сказано иное. */
const listed = (more: object = {}) => ({
  ...{ projectId: GOAL, name: 'Сайт — Ермек', state: 'open' },
  manager: { personId: LEADER, name: 'Нурболат' },
  ...{ managerLeft: false, dueMoves: 0, progress, ...more },
});
const said = (text: string) => ({ text, at: NOW });
const closedAs = (state: string) => ({
  ...{ code: 'PROJECT_CLOSED', kind: 'conflict', payload: { state } },
});

describe('Цель без вложенных: ответы те же, что у v0.18.0', () => {
  it('createProject: заведена, id занят, имя занято', async () => {
    expect(await ask('createProject', goal())).toEqual({ projectId: GOAL });
    expect(await ask('createProject', goal())).toEqual({
      ...{ code: 'PROJECT_ID_TAKEN', kind: 'conflict' },
      payload: { projectId: GOAL },
    });
    const name = ' сайт —  ермек ';
    const other = { projectId: testUuid('other'), name };
    expect(await ask('createProject', goal(other))).toEqual({
      ...{ code: 'PROJECT_NAME_TAKEN', kind: 'conflict' },
      payload: { name: name.trim() },
    });
    expect(await ask('listProjects', { polisId })).toEqual([listed()]);
  });

  it('createProject прошлым днём: день — у цели, в списке его нет', async () => {
    const happened = { day: '2026-05-04', imported: true };
    expect(await ask('createProject', goal({ happened }))).toEqual({
      projectId: GOAL,
    });
    expect(await ask('listProjects', { polisId })).toEqual([listed()]);
    const found = await ask('getProject', { projectId: GOAL });
    expect(found).toMatchObject({ state: 'open', happened });
  });

  it('имя закрытой цели занято и для новой, и для перенесённой', async () => {
    await ask('createProject', goal());
    await complete();
    const taken = {
      ...{ code: 'PROJECT_NAME_TAKEN', kind: 'conflict' },
      payload: { name: 'Сайт — Ермек' },
    };
    const other = goal({ projectId: testUuid('other') });
    expect(await ask('createProject', other)).toEqual(taken);
    const lessons = [
      {
        ...{ key: 'l0', text: 'Урок', outcome: 'done' },
        ...{ from: '2026-05-10', to: '2026-05-11' },
      },
    ];
    const past = { personId: STUDENT, day: '2026-05-04', kind: KIND, lessons };
    expect(await ask('importGoal', { ...other, ...past })).toEqual(taken);
  });

  it('урок открыт: повтор никого не зовёт, цель не закрыть', async () => {
    await ask('createProject', goal());
    const { taskId, ...opened } = await open('l1');
    expect(opened).toEqual({ openedFor: [STUDENT] });
    expect(await open('l1')).toEqual({ taskId, openedFor: [] });

    const inside = {
      ...{ code: 'PROJECT_INSIDE_OPEN', kind: 'conflict' },
      payload: {
        ...{ projects: [], polises: [] },
        tasks: [
          {
            ...{ taskId, text: 'Урок l1', personIds: [STUDENT] },
            app: { name: OWNER, kind: KIND, key: 'l1' },
          },
        ],
      },
    };
    expect(await complete()).toEqual(inside);
    expect(await stop()).toEqual(inside);
    expect(await ask('listAppTasks', { app: OWNER, kind: KIND })).toEqual([
      {
        ...{ taskId, polis: { polisId, name: 'Поток 8' }, text: 'Урок l1' },
        goal: { projectId: GOAL, name: 'Сайт — Ермек' },
        ...{ state: 'open', since: NOW, vacant: false },
        app: {
          ...{ name: OWNER, kind: KIND, key: 'l1' },
          ...{ refs: { lesson: 'l1' }, since: NOW },
        },
        people: [{ person: { personId: STUDENT, name: 'Ермек' }, left: false }],
      },
    ]);
  });

  it('уроки закрыты: повтор говорит false, цель выполнена, дальше PROJECT_CLOSED', async () => {
    await ask('createProject', goal());
    await open('l1');
    expect(await sync('l2')).toEqual({ opened: 1, closed: 1, refused: [] });
    expect(await close('l2')).toEqual({ closed: true });
    expect(await close('l2')).toEqual({ closed: false });
    expect(await ask('listAppTasks', { app: OWNER })).toEqual([]);

    expect(await complete()).toEqual({});
    const over = closedAs('completed');
    expect(await complete()).toEqual(over);
    expect(await stop()).toEqual(over);
    expect(await open('l3')).toEqual(over);
    expect(await sync('l3')).toEqual({
      ...{ opened: 0, closed: 0 },
      refused: [{ key: 'l3', code: 'PROJECT_CLOSED' }],
    });
    const closed = { app: OWNER, at: NOW, words: said('Сдан') };
    const row = listed({ state: 'completed', closed });
    expect(await ask('listProjects', { polisId })).toEqual([row]);
    const mine = { polisId, personId: STUDENT };
    expect(await ask('listProjects', mine)).toEqual([row]);
  });

  it('остановлена: причина в списке, дальше PROJECT_CLOSED', async () => {
    await ask('createProject', goal());
    expect(await stop()).toEqual({});
    expect(await stop()).toEqual(closedAs('stopped'));
    expect(await complete()).toEqual(closedAs('stopped'));
    const closed = { app: OWNER, at: NOW, reason: said('Ушёл с курса') };
    expect(await ask('listProjects', { polisId })).toEqual([
      listed({ state: 'stopped', closed }),
    ]);
  });

  it('importGoal: перенесена, повтор — imported: false, в списке — день закрытия', async () => {
    const past = {
      ...{ personId: STUDENT, day: '2026-05-04', kind: KIND },
      lessons: [
        {
          ...{ key: 'l1', text: 'Урок 1', outcome: 'done' },
          ...{ from: '2026-05-10', to: '2026-05-11' },
        },
      ],
      closed: { outcome: 'completed', day: '2026-06-01', words: 'Сдан' },
    };
    const input = goal(past);
    const answer = { projectId: GOAL, imported: true };
    expect(await ask('importGoal', input)).toEqual(answer);
    const again = { ...answer, imported: false };
    expect(await ask('importGoal', input)).toEqual(again);
    expect(await ask('listProjects', { polisId })).toEqual([
      listed({
        ...{ state: 'completed' },
        closed: {
          ...{ app: OWNER, at: NOW, words: said('Сдан') },
          happened: { day: '2026-06-01', imported: true },
        },
      }),
    ]);
  });
});
