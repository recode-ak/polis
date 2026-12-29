import { beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { EventFile } from '@polis/be-app';
import { checkRecords } from '@polis/be-history';
import { ProjectJsonRepo } from '@polis/be-projects';
import { type Identified, SystemCaller, Trace, UserCaller } from 'dmg-core';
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

// Временно, 270: перенос прошлой учёбы. Приложение целиком, данные на диске;
// каждый шаг — новое приложение, как новый процесс. Чтение перенесённого из
// готовых строк остаётся и после удаления операции: `app.past-goal.test.ts`.

const dir = useTempDir('app-import-goal-');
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
const act = async <T = object>(path: string, input: object, by?: string) =>
  expectOk(await send(path, input, by)) as T;
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
const read = async (path: string, input: object) =>
  plain(await act(path, input));
const history = async (objectId: string) =>
  (await read('history.getHistory', { objectId })).records;
const rows = (name: string) => Bun.file(dir().file(name)).json();
const past = (day: string) => ({ day, imported: true });

const GOAL = testUuid('goal');
let polisId: string;
beforeEach(async () => {
  const made = { name: 'Поток 8', leaderId: LEADER, ownerApp: OWNER };
  const input = { ...made, basis: 'учим' };
  ({ polisId } = await act('polis.registerPolis', input, LEADER));
});

const goal = () => ({
  ...{ projectId: GOAL, polisId, name: 'Сайт — Ермек', result: 'Работает' },
  ...{ managerId: LEADER, personId: STUDENT, day: '2026-05-04' },
  kind: 'study.lesson',
  lessons: Array.from({ length: 14 }, (_, at) => ({
    ...{ key: `e1:l${at}`, text: `Урок ${at + 1}`, outcome: 'done' },
    ...{ from: `2026-05-${at + 10}`, to: `2026-05-${at + 11}` },
  })),
});
const closed = { outcome: 'completed', day: '2026-06-01', words: 'Сдан' };
const importGoal = (more: object = {}) =>
  send('projects.importGoal', { ...goal(), ...more });

describe('App: перенос прошлой цели', () => {
  it('закрытая ложится в закрытый полис, и её читают все чтения', async () => {
    // Полис потока закрывается вместе со своим делом.
    const [flow, deal] = [testUuid('flow'), testUuid('deal')];
    const about = { name: 'Поток 6', kind: 'project', basis: 'учим' };
    const lead = { leaderId: LEADER, ownerApp: OWNER };
    const inner = { polisId: flow, parentId: polisId, ...about, ...lead };
    await act('polis.foundPolis', inner, LEADER);
    const own = { projectId: deal, polisId, ownPolisId: flow };
    const course = { ...own, name: 'Поток 6', result: 'Прошли курс' };
    await act('projects.createProject', course, LEADER);
    const over = { projectId: deal, reason: 'Поток окончен' };
    await act('projects.stopProject', over, LEADER);
    expect(await read('polis.getPolis', { polisId: flow })).toMatchObject({
      closed: { at: NOW },
    });
    const kept = await rows('polis.polis.json');
    polisId = flow;
    expect(expectOk(await importGoal({ closed }))).toMatchObject({
      imported: true,
    });

    const mine = { polisId, personId: STUDENT };
    const [found, ...others] = await read('projects.listProjects', mine);
    expect(others).toEqual([]);
    expect(found).toMatchObject({
      ...{ projectId: GOAL, state: 'completed' },
      closed: { app: OWNER, happened: past('2026-06-01') },
    });
    const project = await read('projects.getProject', { projectId: GOAL });
    expect(project).toMatchObject({ happened: past('2026-05-04') });
    expect(await rows('polis.polis.json')).toEqual(kept);
    const tasks = await read('projects.listTasks', { polisId, goalId: GOAL });
    expect(tasks).toHaveLength(14);
    const [first] = tasks;
    expect(first).toMatchObject({
      ...{ text: 'Урок 1', state: 'done', since: NOW },
      ...{ goal: { projectId: GOAL }, happened: past('2026-05-10') },
      closed: { at: NOW, happened: past('2026-05-11') },
    });
    const { taskId } = first;
    expect(await read('projects.getTask', { taskId })).toEqual(first);

    expect(await history(GOAL)).toMatchObject([
      { kind: 'created', app: OWNER, happened: past('2026-05-04') },
      { kind: 'completed', app: OWNER, happened: past('2026-06-01') },
    ]);
    expect(await history(taskId)).toMatchObject([
      { kind: 'appOpened', app: OWNER, happened: past('2026-05-10') },
      { kind: 'appClosed', app: OWNER, happened: past('2026-05-11') },
    ]);
    const ids = [GOAL, ...tasks.map((task: { taskId: string }) => task.taskId)];
    await checkRecords(new EventFile(dir().file('events.json')), ids);
  });

  it('вложенная с уроками — начата прошлым днём: в чтениях, истории и на диске', async () => {
    const outer = testUuid('student');
    const about = { name: 'Ермек', result: 'Окончил', managerId: LEADER };
    const top = { projectId: outer, polisId, ...about };
    await act('projects.createProject', top, LEADER);
    const [gone, live] = [testUuid('gone'), testUuid('live')];
    const left = { outcome: 'stopped', day: '2026-06-01', reason: 'Ушёл' };
    const one = { projectId: gone, name: 'Бот', closed: left };
    expectOk(await importGoal({ goalId: outer, ...one }));
    const [lesson] = goal().lessons;
    const other = { ...lesson, key: 'e2:l1' };
    const two = { projectId: live, name: 'Сайт', lessons: [other] };
    expectOk(await importGoal({ goalId: outer, ...two }));

    const nested = await read('projects.listNestedGoals', { goalId: outer });
    expect(nested).toMatchObject([
      { projectId: gone, state: 'stopped', step: 'started' },
      { projectId: live, state: 'open', step: 'started' },
    ]);
    const began = { app: OWNER, at: NOW, happened: past('2026-05-04') };
    expect(await history(gone)).toMatchObject([
      { kind: 'created', no: 1, ...began },
      { kind: 'goalStarted', no: 2, ...began },
      { kind: 'stopped', no: 3, app: OWNER, happened: past('2026-06-01') },
    ]);
    await checkRecords(new EventFile(dir().file('events.json')), [gone, live]);

    const twice = await send('projects.startGoal', { projectId: live }, LEADER);
    expectErr(twice, 'PROJECT_GOAL_WRONG_STATE');
    const sent = { projectId: live, ready: 'Сайт', where: 'сеть' };
    await act('projects.submitGoal', sent, LEADER);
    const yes = { projectId: live, words: 'Да', basis: 'own' };
    await act('projects.acceptGoal', yes, LEADER);
    const kinds = (await history(live)).map(
      ({ kind }: { kind: string }) => kind,
    );
    expect(kinds).toEqual([
      ...['created', 'goalStarted', 'goalSubmitted', 'completed'],
    ]);
  });

  it('открытая: следующий урок открывают как обычно, потом цель закрывают', async () => {
    expectOk(await importGoal());
    const next = {
      ...{ kind: 'study.lesson', key: 'e1:l14', text: 'Урок 15', refs: {} },
      ...{ personIds: [STUDENT], polisId, goalId: GOAL },
    };
    await act('projects.openAppTask', next);
    const end = { projectId: GOAL, words: 'Сдан' };
    expectErr(
      await send('projects.completeProject', end),
      'PROJECT_INSIDE_OPEN',
    );
    const { kind, key } = next;
    const over = { kind, key, outcome: 'done' };
    expect(await act('projects.closeAppTask', over)).toEqual({ closed: true });
    await act('projects.completeProject', end);

    const project = await read('projects.getProject', { projectId: GOAL });
    expect(project).toMatchObject({
      ...{ state: 'completed', happened: past('2026-05-04') },
      closed: { app: OWNER, at: NOW },
    });
    expect(project.closed).not.toHaveProperty('happened');
    const tasks = await read('projects.listTasks', { polisId, goalId: GOAL });
    expect(tasks).toHaveLength(15);
  });

  it('оборвалось на записи цели — повтор заводит её, а уроков столько же', async () => {
    const save = spyOn(ProjectJsonRepo.prototype, 'save');
    save.mockRejectedValueOnce(new Error('сбой'));
    expectErr(await importGoal({ closed }), 'SERVER_INTERNAL');
    save.mockRestore();
    const lessons = await rows('projects.task.json');
    expect(lessons).toHaveLength(14);

    expect(expectOk(await importGoal({ closed }))).toMatchObject({
      imported: true,
    });
    expect(await rows('projects.task.json')).toEqual(lessons);
    expect(expectOk(await importGoal({ closed }))).toMatchObject({
      imported: false,
    });
    expect(await rows('projects.project.json')).toHaveLength(1);
  });

  it('история не записалась — ошибка сейчас и на каждый повтор', async () => {
    const put = spyOn(EventFile.prototype, 'put');
    put.mockRejectedValueOnce(new Error('сбой'));
    expectErr(await importGoal({ closed }), 'SERVER_INTERNAL');
    put.mockRestore();
    expect(await rows('projects.project.json')).toHaveLength(1);
    const lessons = await rows('projects.task.json');
    expectErr(await importGoal({ closed }), 'SERVER_INTERNAL');
    expect(await rows('projects.task.json')).toEqual(lessons);
  });

  it('законченных уроков нет: цель с прошлым днём, потом обычный урок', async () => {
    const { projectId, name, result, managerId } = goal();
    const about = { projectId, polisId, name, result, managerId };
    const happened = past('2026-05-04');
    await act('projects.createProject', { ...about, happened });
    await act('projects.openAppTask', {
      ...{ kind: 'study.lesson', key: 'e1:l0', text: 'Урок 1', refs: {} },
      ...{ personIds: [STUDENT], polisId, goalId: GOAL },
    });
    const project = await read('projects.getProject', { projectId: GOAL });
    expect(project).toMatchObject({ state: 'open', happened });
  });
});
