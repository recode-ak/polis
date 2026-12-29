import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { createProjectsModule } from '../../projects.module';
import {
  ALONE,
  AppTaskUcStand,
  SCHOOL,
} from '../../task/uc/app-task-uc.fixture';
import {
  fromApp,
  GOALS,
  MARAT,
  OLEG,
  OUTER,
  POLIS,
  T0,
  VERA,
} from './project-uc.fixture';

// Школа: полис потока → цель студента → учебный проект → урок.

const STUDENT = testUuid('student');
const past = (day: string) => ({ day, imported: true });

let stand: AppTaskUcStand;
beforeEach(() => {
  stand = new AppTaskUcStand();
});

const send = (uc: string, input: object) =>
  createProjectsModule(stand.deps).dispatch(
    { uc, input } as never,
    ALONE,
    fromApp(SCHOOL),
  );
/** Цель студента, верхняя. */
const seedOuter = () =>
  stand.seedOther({ uuid: OUTER, name: 'Студент', managerId: VERA });
const rowOf = (uuid: string) => stand.repo.restoredOrThrow(uuid).snapshot();

describe('живое школы', () => {
  const projects = [1, 2, 3, 4].map((no) => testUuid(`учебный ${no}`));
  const add = (projectId: string, no: number, more: object = {}) =>
    send('addGoal', {
      ...{ goalId: OUTER, projectId, name: `Проект ${no}` },
      ...{ result: 'Работает', managerId: OLEG, ...more },
    });
  const task = (no: number) => ({ kind: 'study.lesson', key: `урок ${no}` });
  const open = (goalId: string, no: number) =>
    send('openAppTask', {
      ...{ ...task(no), text: 'Урок', polisId: POLIS, goalId, refs: {} },
      personIds: [STUDENT],
    });
  const end = (no: number, outcome = 'done') =>
    send('closeAppTask', { ...task(no), outcome });
  const complete = (projectId: string, words?: string) =>
    send('completeProject', { projectId, words });
  const stop = () => send('stopProject', { projectId: OUTER, reason: 'Ушёл' });
  const states = () => projects.map((id) => rowOf(id).state);
  const study = async () => {
    seedOuter();
    for (const [at, id] of projects.entries()) {
      expectOk(await add(id, at + 1));
      expectOk(await open(id, at));
    }
  };

  it('В21: последний проект выполнен — цель студента закрывается без слов', async () => {
    await study();
    for (const [at, id] of projects.entries()) {
      expectErr(await complete(OUTER), 'PROJECT_INSIDE_OPEN');
      expectErr(await complete(id, 'Сдан'), 'PROJECT_INSIDE_OPEN');
      expectOk(await end(at));
      expectOk(await complete(id, 'Сдан'));
    }
    expectOk(await complete(OUTER));
    expect(rowOf(OUTER)).toMatchObject({
      ...{ state: 'completed', closed: { app: SCHOOL } },
    });
  });

  it('В21: ушёл — уроки закрыть, затем одна остановка; оборвали — повтор доводит', async () => {
    await study();
    expectOk(await end(0));
    expectOk(await complete(projects[0] ?? '', 'Сдан'));
    expectOk(await end(1, 'cancelled'));
    // Оборвали здесь: два урока ещё открыты, и цель не остановилась.
    expectErr(await stop(), 'PROJECT_INSIDE_OPEN');
    expect(states()).toEqual(['completed', 'open', 'open', 'open']);
    for (const at of [1, 2, 3]) expectOk(await end(at, 'cancelled'));
    expectOk(await stop());
    expect(rowOf(OUTER).state).toBe('stopped');
    expect(states()).toEqual(['completed', 'stopped', 'stopped', 'stopped']);
    expect(expectErr(await stop(), 'PROJECT_CLOSED').payload).toEqual({
      state: 'stopped',
    });
  });

  it('В25: заведена задним числом, затем урок и завершение', async () => {
    seedOuter();
    const [id = ''] = projects;
    expectOk(await add(id, 1, { happened: past('2026-05-10') }));
    expect(rowOf(id)).toMatchObject({ happened: past('2026-05-10') });
    expectOk(await open(id, 1));
    expectOk(await end(1));
    expectOk(await complete(id, 'Сдан'));
    expect(stand.repo.restoredOrThrow(id).step).toBe('done');
  });

  it('В13: урок в сданную — отказ, и в сверке; вернули — можно', async () => {
    stand.seedGoals();
    const goalId = GOALS.submitted;
    const { payload } = expectErr(
      await open(goalId, 1),
      'PROJECT_GOAL_WRONG_STATE',
    );
    expect(payload).toEqual({ step: 'submitted' });
    const { kind, key } = task(1);
    const said = { key, text: 'Урок', polisId: POLIS, goalId, refs: {} };
    const items = [{ ...said, personIds: [STUDENT] }];
    const sync = () => send('syncAppTasks', { kind, items });
    expect(expectOk(await sync())).toEqual({
      ...{ opened: 0, closed: 0 },
      refused: [{ key, code: 'PROJECT_GOAL_WRONG_STATE' }],
    });
    expect(stand.tasks.saved).toEqual([]);
    const back = { words: 'Нет цен', basis: 'own' } as const;
    stand.givenGoal(goalId, (g) => g.returnGoal(back, {}, MARAT, T0));
    expect(expectOk(await sync())).toMatchObject({ opened: 1, refused: [] });
  });
});
