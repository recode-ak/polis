import { beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { ImportGoalUcDef } from '@polis/domain/projects';
import {
  type Caller,
  GuestCaller,
  type Identified,
  type InputOf,
} from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  ALONE,
  AppTaskUcStand,
  BEHIND,
  SCHOOL,
} from '../../task/uc/app-task-uc.fixture';
import { OTHER_POLIS, TASK } from '../../task/uc/task-uc.fixture';
import { ImportGoalUc } from './import-goal.uc';
import {
  as,
  fromApp,
  MARAT,
  POLIS,
  PROJECT,
  T1,
  VERA,
} from './project-uc.fixture';

// Временно, 270: прошлая цель студента ложится вместе с уроками одним вызовом.

type Input = InputOf<typeof ImportGoalUcDef>;

const STUDENT = testUuid('student');
const past = (day: string) => ({ day, imported: true });
const lesson = (no: number, more: Partial<Input['lessons'][number]> = {}) => ({
  ...{ key: `enrol-1:lesson-${no}`, text: `Урок ${no}` },
  ...{ from: `2026-05-${10 + no}`, to: `2026-05-${11 + no}` },
  outcome: 'done' as const,
  ...more,
});
const goal: Input = {
  ...{ projectId: PROJECT, polisId: POLIS, name: 'Сайт — Вера' },
  ...{ result: 'Работает', managerId: VERA, personId: STUDENT },
  ...{ day: '2026-05-10', kind: 'study.lesson' },
  lessons: Array.from({ length: 14 }, (_, at) => lesson(at + 1)),
};
const done = {
  closed: { outcome: 'completed', day: '2026-06-01', words: 'Проект сдан' },
} as const;
const left = {
  closed: { outcome: 'stopped', day: '2026-05-20', reason: 'Ушёл' },
} as const;

let stand: AppTaskUcStand;
beforeEach(() => {
  stand = new AppTaskUcStand();
});

const act = (
  more: Partial<Input> = {},
  { caller = ALONE as Caller<Identified>, app = SCHOOL as string | null } = {},
) =>
  new ImportGoalUc(stand.deps, stand.module).handle(
    { ...goal, ...more },
    caller,
    fromApp(app ?? undefined),
  );
const IMPORTED = { projectId: PROJECT, imported: true };
const REPEATED = { projectId: PROJECT, imported: false };
const lessons = () => stand.tasks.saved;
/** История дошла до файла: стенд сам её туда не кладёт. */
const recorded = () => stand.events.put(stand.ctx.published);
const nothing = () => {
  stand.expectNothingWritten();
  expect(lessons()).toEqual([]);
};

describe('ImportGoalUc', () => {
  it('закрытая цель и 14 уроков — и в закрытый полис; день у каждого начала и конца', async () => {
    stand.shut.add(POLIS);
    expect(expectOk(await act(done))).toEqual(IMPORTED);

    const project = stand.repo.restoredOrThrow(PROJECT).snapshot();
    expect(project).toMatchObject({
      ...{ polisId: POLIS, name: goal.name, result: goal.result },
      ...{ managerId: VERA, createdAt: T1, happened: past(goal.day) },
      state: 'completed',
      closed: {
        ...{ app: SCHOOL, at: T1, happened: past('2026-06-01') },
        words: { text: 'Проект сдан', at: T1 },
      },
    });
    // В «Делах», а не в «Текущих».
    expect(project.current).toBeUndefined();
    expect(lessons()).toHaveLength(14);
    expect(lessons()[1]).toMatchObject({
      ...{ polisId: POLIS, goalId: PROJECT, text: 'Урок 2', state: 'done' },
      ...{ createdAt: T1, happened: past('2026-05-12') },
      app: {
        ...{ name: SCHOOL, kind: 'study.lesson' },
        ...{ key: 'enrol-1:lesson-2', refs: {} },
      },
      people: [{ personId: STUDENT }],
      closed: { at: T1, happened: past('2026-05-13') },
    });
  });

  it('автор каждой записи — приложение; событий приложениям нет', async () => {
    expectOk(await act({ ...done, lessons: [lesson(1)] }));
    const names = stand.past.map(({ name }) => String(name));
    expect(names).toEqual([
      'projects.task.appOpened',
      'projects.task.appClosed',
      'projects.project.created',
      'projects.project.completed',
    ]);
    for (const { payload } of stand.past) {
      expect(payload).toMatchObject({ app: SCHOOL, at: T1 });
      expect(payload).not.toHaveProperty('by');
      expect(payload).toHaveProperty('happened.imported', true);
    }
    expect(stand.told()).toEqual([]);
  });

  it('остановленная — с причиной; урок без завершения — cancelled', async () => {
    const dropped = lesson(2, { outcome: 'cancelled' });
    expectOk(await act({ ...left, lessons: [lesson(1), dropped] }));
    expect(stand.repo.restoredOrThrow(PROJECT).snapshot()).toMatchObject({
      state: 'stopped',
      closed: {
        ...{ app: SCHOOL, happened: past('2026-05-20') },
        reason: { text: 'Ушёл', at: T1 },
      },
    });
    expect(lessons().map(({ state }) => state)).toEqual(['done', 'cancelled']);
    expect(stand.told()).toEqual([]);
  });

  it('не закрыта — остаётся открытой; в закрытый полис — POLIS_CLOSED', async () => {
    stand.shut.add(POLIS);
    expectErr(await act(), 'POLIS_CLOSED');
    nothing();
    stand.shut.clear();
    expect(expectOk(await act())).toEqual(IMPORTED);
    expect(stand.repo.restoredOrThrow(PROJECT).isOpen).toBe(true);
    expect(lessons().every(({ state }) => state === 'done')).toBe(true);
  });

  it('ведущий не член полиса: закрытой не помеха, открытой — отказ', async () => {
    const managerId = testUuid('ментор ушёл');
    const { payload } = expectErr(
      await act({ managerId }),
      'PROJECT_MANAGER_NOT_MEMBER',
    );
    expect(payload).toEqual({ managerId });
    nothing();
    expectOk(await act({ managerId, ...done }));
  });

  it('повтор ничего не меняет, что бы в нём ни было и что бы ни стало с полисом', async () => {
    expectOk(await act());
    await recorded();
    const [project, tasks] = [stand.repo.saved.length, lessons().length];
    const events = stand.ctx.published.length;
    stand.shut.add(POLIS);
    for (const more of [
      {},
      done,
      { name: 'Другое имя', lessons: [lesson(1, { key: 'новый' })] },
      { day: '2099-01-01', managerId: testUuid('чужой') },
    ]) {
      expect(expectOk(await act(more))).toEqual(REPEATED);
    }
    expect(stand.repo.saved).toHaveLength(project);
    expect(lessons()).toHaveLength(tasks);
    expect(stand.ctx.published).toHaveLength(events);
  });

  it('сбой на записи цели: повтор заводит цель, а уроков столько же', async () => {
    spyOn(stand.repo, 'save').mockRejectedValueOnce(new Error('сбой'));
    expectErr(await act(done), 'SERVER_INTERNAL');
    expect(lessons()).toHaveLength(14);
    // История записанных уроков уже ушла: повтор её не удвоит.
    expect(stand.past).toHaveLength(28);
    await recorded();

    expect(expectOk(await act(done))).toEqual(IMPORTED);
    expect(lessons()).toHaveLength(14);
    expect(stand.past).toHaveLength(30);
    expect(stand.repo.restoredOrThrow(PROJECT).isOpen).toBe(false);
  });

  it('цель и уроки есть, а истории нет — повтор говорит о сбое, а не «уже есть»', async () => {
    expectOk(await act(done));
    const [project, tasks] = [stand.repo.saved.length, lessons().length];
    expectErr(await act(done), 'SERVER_INTERNAL');
    expect(stand.repo.saved).toHaveLength(project);
    expect(lessons()).toHaveLength(tasks);
    await recorded();
    expect(expectOk(await act(done))).toEqual(REPEATED);
  });

  it('уроки есть, а ни цели, ни их истории — повтор цель не заводит', async () => {
    spyOn(stand.repo, 'save').mockRejectedValueOnce(new Error('сбой'));
    expectErr(await act(done), 'SERVER_INTERNAL');
    expectErr(await act(done), 'SERVER_INTERNAL');
    expect(stand.repo.saved).toEqual([]);
  });

  it('истории нет — это сбой: причина в логе, а не только в ответе', async () => {
    expectOk(await act(done));
    expectErr(await act(done), 'SERVER_INTERNAL');

    const failures = stand.ctx.logs.filter(({ level }) => level === 'error');
    expect(JSON.stringify(failures)).toContain(
      `Перенос цели ${PROJECT}: записана без истории`,
    );
  });

  it('уроки — одной записью файла; в событии урока — имя цели', async () => {
    const write = spyOn(stand.tasks, 'saveAll');
    expectOk(await act(done));
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0]?.[0]).toHaveLength(14);
    expect(stand.past[0]?.payload).toMatchObject({
      goal: { projectId: PROJECT, name: goal.name },
    });
  });

  it('id занят целью другого полиса, задачей или полисом — PROJECT_ID_TAKEN', async () => {
    stand.seedOther({ uuid: PROJECT, polisId: OTHER_POLIS });
    expectErr(await act(), 'PROJECT_ID_TAKEN');
    await stand.recordOf(TASK);
    const { payload } = expectErr(
      await act({ projectId: TASK }),
      'PROJECT_ID_TAKEN',
    );
    expect(payload).toEqual({ projectId: TASK });
    nothing();
  });

  it('любой день позже сегодняшнего — отказ называет его, не записано ничего; сегодня — можно', async () => {
    // Сейчас — полночь 1 февраля 2027 по UTC.
    const [today, ahead] = ['2027-02-01', '2027-02-02'];
    for (const more of [
      { day: ahead },
      { lessons: [lesson(1), lesson(2, { from: ahead })] },
      { lessons: [lesson(1), lesson(2, { to: ahead })] },
      { closed: { ...done.closed, day: ahead } },
      { closed: { ...left.closed, day: ahead } },
    ]) {
      const { payload } = expectErr(await act(more), 'PROJECT_DAY_AHEAD');
      expect(payload).toEqual({ day: ahead });
    }
    nothing();
    const last = lesson(1, { from: today, to: today });
    const closed = { ...done.closed, day: today };
    expectOk(await act({ day: today, lessons: [last], closed }));
  });

  it('порядок дней не сверяется', async () => {
    const back = lesson(1, { from: '2026-05-20', to: '2026-05-01' });
    expectOk(await act({ day: '2026-06-30', lessons: [back], ...done }));
  });

  it('имя в полисе уже было — PROJECT_NAME_TAKEN', async () => {
    stand.seedOther({ name: goal.name });
    expectErr(await act(done), 'PROJECT_NAME_TAKEN');
    nothing();
  });

  it('не хозяин, без имени, команда polis, хозяин не назван — ACCESS_DENIED', async () => {
    for (const app of ['u7-dev', null, 'cli']) {
      expectErr(await act({}, { app }), 'ACCESS_DENIED');
    }
    stand.owners = {};
    expectErr(await act(), 'ACCESS_DENIED');
    nothing();
  });

  it('человеку и гостю закрыта; человек за вызовом приложения ничего не меняет', async () => {
    for (const caller of [as(MARAT), new GuestCaller<Identified>()]) {
      expectErr(await act({}, { caller }), 'UNAUTHORIZED');
    }
    nothing();
    expectOk(await act({}, { caller: BEHIND }));
    expect(stand.past[0]?.payload).toMatchObject({ app: SCHOOL });
  });

  it('уроков нет, исход или закрытие незнакомы — INPUT_VALIDATION', async () => {
    const wrong = [
      { lessons: [] },
      { lessons: [{ ...lesson(1), outcome: 'expired' }] },
      { closed: { outcome: 'cancelled', day: '2026-06-01', reason: 'Так' } },
      { closed: { outcome: 'completed', day: '2026-06-01' } },
      { closed: { outcome: 'stopped', day: '2026-06-01' } },
    ];
    for (const more of wrong) {
      expectErr(await act(more as never), 'INPUT_VALIDATION');
    }
    nothing();
  });

  it('описание говорит, что операция временная', () => {
    expect(ImportGoalUcDef.description).toStartWith(
      'Временная, для переноса прошлого, будет удалена.',
    );
  });
});
