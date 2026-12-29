import { expect, it } from 'bun:test';
import { EventFile } from '@polis/be-app';
import { checkRecords } from '@polis/be-history';
import {
  type Caller,
  GuestCaller,
  type Identified,
  UserCaller,
} from 'dmg-core';
import {
  AwaitingBus,
  expectOk,
  MemoryLogger,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from './app';

// Перенесённые цель, её урок и вложенная — готовыми строками файлов: читаются и тогда,
// когда операции, которая их записала, уже нет.

const dir = useTempDir('app-past-goal-');
const T0 = Date.UTC(2027, 0, 10);
const APP = 'open-school';
const [GOAL, LESSON] = [testUuid('goal'), testUuid('lesson')];
/** Внутри неё — начата и остановлена приложением. */
const NESTED = testUuid('nested');
const [LEADER, STUDENT] = [testUuid('nurbolat'), testUuid('ermek')];
const people = [
  person({ uuid: LEADER, name: 'Нурболат', telegramId: 1001 }),
  person({ uuid: STUDENT, name: 'Ермек', telegramId: 1002 }),
];
const past = (day: string) => ({ day, imported: true });
const entity = { createdAt: T0, updatedAt: T0, version: 1, lastRecord: 2 };
const [began, ended] = [past('2026-05-04'), past('2026-06-01')];
const [from, to] = [past('2026-05-10'), past('2026-05-11')];
const about = { name: 'Сайт — Ермек', result: 'Работает', managerId: LEADER };
const lesson = { kind: 'study.lesson', key: 'e1:l1', refs: {} };
const text = 'Урок 1';

const { kind: taskKind, ...own } = lesson;
const by = { at: T0, app: APP };

const project = (polisId: string) => ({
  ...{ ...entity, uuid: GOAL, polisId, ...about, happened: began },
  ...{ formerNames: [], dueMoves: 0, stages: [], dropped: [] },
  ...{ stageDueMoves: 0, addedAfterStart: 0, state: 'completed' },
  closed: {
    ...{ record: 2, app: APP, at: T0, happened: ended },
    words: { text: 'Сдан', at: T0 },
  },
});
const nested = (polisId: string) => ({
  ...project(polisId),
  ...{ uuid: NESTED, name: 'Бот', state: 'stopped', lastRecord: 3 },
  closed: {
    ...{ record: 3, app: APP, at: T0, happened: ended },
    reason: { text: 'Ушёл', at: T0 },
  },
  // Кто начал, в состоянии нет: начало приложение, оно и день — в записи.
  nested: { goalId: GOAL, order: 1, step: 'started' },
});
const task = (polisId: string) => ({
  ...{ ...entity, uuid: LESSON, polisId, goalId: GOAL, text },
  ...{ app: { name: APP, ...lesson }, people: [{ personId: STUDENT }] },
  ...{ happened: from, state: 'done' },
  closed: { record: 2, at: T0, happened: to },
});
const events = (polisId: string) => {
  const goal = { projectId: GOAL, name: about.name };
  const inside = { ...about, name: 'Бот', goal, happened: began };
  const opened = { ...{ taskKind, ...own, text }, polisId, goal };
  const rows = [
    ['projects.project.created', GOAL, 1, { ...about, happened: began }],
    ['projects.project.completed', GOAL, 2, { words: 'Сдан', happened: ended }],
    ['projects.project.created', NESTED, 1, inside],
    ['projects.project.goalStarted', NESTED, 2, { happened: began }],
    [
      ...(['projects.project.stopped', NESTED, 3] as const),
      { reason: 'Ушёл', happened: ended },
    ],
    [
      ...(['projects.task.appOpened', LESSON, 1] as const),
      { ...opened, personIds: [STUDENT], happened: from },
    ],
    ['projects.task.appClosed', LESSON, 2, { outcome: 'done', happened: to }],
  ] as const;
  return rows.map(([event, objectId, no, said], at) => ({
    ...{ uuid: testUuid(`event-${at}`), objectId, event, no, ...by, ...said },
  }));
};

const file = (name: string) => Bun.file(dir().file(name));
const write = (name: string, rows: readonly object[]) =>
  file(name).write(JSON.stringify(rows));

const run = async (
  path: string,
  input: object,
  caller: Caller<Identified> = new GuestCaller(),
) => {
  const [module = '', uc = ''] = path.split('.');
  const res = await new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger() },
  ).dispatchByName(module, { uc, input }, caller, testTrace());
  return JSON.parse(JSON.stringify(expectOk(res)));
};

it('перенесённые цель, урок и вложенная читаются из готовых строк, с днями и историей', async () => {
  const made = { name: 'Поток 8', leaderId: LEADER, basis: 'учим' };
  const leader = new UserCaller({ uuid: LEADER });
  const { polisId } = await run('polis.registerPolis', made, leader);
  await write('projects.project.json', [
    ...[project(polisId), nested(polisId)],
  ]);
  await write('projects.task.json', [task(polisId)]);
  const before = await file('events.json').json();
  await write('events.json', [...before, ...events(polisId)]);

  const mine = { polisId, personId: STUDENT };
  const said = {
    ...{ projectId: GOAL, state: 'completed' },
    closed: { app: APP, at: T0, happened: ended },
  };
  expect(await run('projects.listProjects', mine)).toMatchObject([said]);
  const goal = await run('projects.getProject', { projectId: GOAL });
  expect(goal).toMatchObject({ ...said, happened: began });
  const shown = {
    ...{ taskId: LESSON, state: 'done', since: T0, happened: from },
    closed: { at: T0, happened: to },
  };
  expect(await run('projects.listTasks', { polisId })).toMatchObject([shown]);
  const one = await run('projects.getTask', { taskId: LESSON });
  expect(one).toMatchObject(shown);

  const inside = { projectId: NESTED, state: 'stopped', step: 'started' };
  const nestedGoals = await run('projects.listNestedGoals', { goalId: GOAL });
  expect(nestedGoals).toMatchObject([inside]);
  const stopped = await run('projects.getProject', { projectId: NESTED });
  expect(stopped).toMatchObject({
    ...{ projectId: NESTED, state: 'stopped', happened: began },
    nested: { step: 'started', within: [{ projectId: GOAL }] },
    closed: { app: APP, happened: ended, reason: { text: 'Ушёл' } },
  });
  expect(stopped.nested).not.toHaveProperty('started');

  const history = async (objectId: string) =>
    (await run('history.getHistory', { objectId })).records;
  expect(await history(GOAL)).toMatchObject([
    { kind: 'created', app: APP, happened: began },
    { kind: 'completed', app: APP, happened: ended },
  ]);
  expect(await history(NESTED)).toMatchObject([
    { kind: 'created', app: APP, happened: began, goal: { projectId: GOAL } },
    { kind: 'goalStarted', no: 2, app: APP, happened: began },
    { kind: 'stopped', app: APP, happened: ended },
  ]);
  expect(await history(LESSON)).toMatchObject([
    { kind: 'appOpened', app: APP, happened: from },
    { kind: 'appClosed', app: APP, happened: to },
  ]);
  const ids = [GOAL, NESTED, LESSON];
  await checkRecords(new EventFile(dir().file('events.json')), ids);
});
