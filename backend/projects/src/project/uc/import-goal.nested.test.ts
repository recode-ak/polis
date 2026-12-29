import { beforeEach, describe, expect, it, spyOn } from 'bun:test';
import type { ImportGoalUcDef, ProjectAr } from '@polis/domain/projects';
import type { InputOf } from 'dmg-core';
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
  LEADER,
  MARAT,
  OLEG,
  OUTER,
  POLIS,
  PROJECT,
  T0,
  TEAM,
  VERA,
} from './project-uc.fixture';

// Школа: полис потока → цель студента → учебный проект → урок. Прошлое — одним
// вызовом на цель, живое — прежними операциями. Временное, 270, — importGoal.

type Input = InputOf<typeof ImportGoalUcDef>;

const STUDENT = testUuid('student');
const past = (day: string) => ({ day, imported: true });
const lesson = (no: number) => ({
  ...{ key: `enrol-1:lesson-${no}`, text: `Урок ${no}` },
  ...{ from: '2026-05-11', to: '2026-05-12', outcome: 'done' as const },
});
const goal: Input = {
  ...{ projectId: PROJECT, polisId: POLIS, name: 'Проект 1' },
  ...{ result: 'Работает', managerId: VERA, personId: STUDENT },
  ...{ day: '2026-05-10', kind: 'study.lesson' },
  lessons: [lesson(1), lesson(2)],
};
const done = {
  closed: { outcome: 'completed', day: '2026-06-01', words: 'Сдан' },
} as const;
const left = {
  closed: { outcome: 'stopped', day: '2026-05-20', reason: 'Ушёл' },
} as const;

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
const act = (more: Partial<Input> = {}) =>
  send('importGoal', { ...goal, ...more });
/** Цель студента, верхняя; `acts` — что с ней стало. */
const seedOuter = (...acts: Parameters<AppTaskUcStand['givenGoal']>[1][]) =>
  stand.seedOther({ uuid: OUTER, name: 'Студент', managerId: VERA }, ...acts);
const rowOf = (uuid: string) => stand.repo.restoredOrThrow(uuid).snapshot();
const outcomes = {
  открытую: [],
  выполненную: [(g: ProjectAr) => g.complete(LEADER, T0, 'Готово')],
  остановленную: [(g: ProjectAr) => g.stop('Ушёл', LEADER, T0)],
};
const IMPORTED = { projectId: PROJECT, imported: true };

describe('В22: importGoal во внешнюю', () => {
  describe.each(Object.entries(outcomes))('%s', (_, acts) => {
    it.each([
      ['выполненная', done, 'completed', 'next'],
      ['остановленная', left, 'stopped', 'started'],
    ] as const)(
      '%s ложится, и в закрытом полисе',
      async (_, how, state, step) => {
        const outer = seedOuter(...acts).snapshot();
        stand.shut.add(POLIS);
        expect(expectOk(await act({ goalId: OUTER, ...how }))).toEqual(
          IMPORTED,
        );
        const { closed } = how;
        expect(rowOf(PROJECT)).toMatchObject({
          ...{ state, nested: { goalId: OUTER, order: 1, step } },
          ...{ happened: past(goal.day) },
          closed: { app: SCHOOL, happened: past(closed.day) },
        });
        expect(rowOf(OUTER)).toEqual(outer);
        expect(stand.tasks.saved.map(({ goalId }) => goalId)).toEqual([
          ...[PROJECT, PROJECT],
        ]);
        expect(stand.told()).toEqual([]);
        const created = stand.past.find(({ name }) =>
          name.endsWith('.created'),
        );
        expect(created?.payload).toMatchObject({
          goal: { projectId: OUTER, name: 'Студент' },
        });
      },
    );
  });

  it('открытая — в открытую; в закрытую — PROJECT_CLOSED с исходом', async () => {
    seedOuter();
    expectOk(await act({ goalId: OUTER }));
    expect(rowOf(PROJECT)).toMatchObject({ state: 'open' });
    for (const [state, acts] of [
      ['completed', outcomes.выполненную],
      ['stopped', outcomes.остановленную],
    ] as const) {
      stand = new AppTaskUcStand();
      seedOuter(...acts);
      const res = await act({ goalId: OUTER });
      const { payload } = expectErr(res, 'PROJECT_CLOSED');
      expect(payload).toEqual({ state });
      stand.expectNothingWritten();
    }
  });

  it('внешняя сдана — отказ любой; выполнили прямо из сданной — закрытая ложится', async () => {
    stand.seedGoals();
    const goalId = GOALS.submitted;
    for (const how of [{}, done, left]) {
      const res = await act({ goalId, ...how });
      const { payload } = expectErr(res, 'PROJECT_GOAL_WRONG_STATE');
      expect(payload).toEqual({ step: 'submitted' });
    }
    stand.expectNothingWritten();
    stand.givenGoal(goalId, (g) => g.complete({ app: SCHOOL }, T0, 'Сдан'));
    expectOk(await act({ goalId, ...done }));
  });

  it('у внешней свой полис или стадии — отказ и закрытой', async () => {
    stand.seedOther({ uuid: OUTER, name: 'Студент', ownPolisId: TEAM });
    const own = await act({ goalId: OUTER, ...done });
    expectErr(own, 'PROJECT_HAS_OWN_POLIS');
    const stage = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };
    seedOuter((g) => g.addStage(stage, VERA, T0));
    const staged = await act({ goalId: OUTER, ...done });
    expect(expectErr(staged, 'PROJECT_PLAN_BUSY').payload).toEqual({
      ...{ stages: 1, goals: 0 },
    });
    stand.expectNothingWritten();
  });

  it('внешней нет или она в другом полисе — PROJECT_NOT_FOUND', async () => {
    stand.seedOther({ uuid: OUTER, polisId: TEAM });
    for (const goalId of [OUTER, testUuid('нет такой')]) {
      const { payload } = expectErr(
        await act({ goalId, ...done }),
        'PROJECT_NOT_FOUND',
      );
      expect(payload).toEqual({ projectId: goalId });
    }
    stand.expectNothingWritten();
  });

  it('before — перед соседней; соседней нет — PROJECT_NOT_FOUND', async () => {
    stand.seedGoals();
    const wrong = [
      { goalId: OUTER, before: OUTER },
      // Верхних не ставят: соседних у неё нет.
      { before: GOALS.started },
    ];
    for (const more of wrong) {
      const res = await act({ ...more, ...done });
      const { payload } = expectErr(res, 'PROJECT_NOT_FOUND');
      expect(payload).toEqual({ projectId: more.before });
    }
    stand.expectNothingWritten();
    expectOk(await act({ goalId: OUTER, before: GOALS.started, ...done }));
    expect(rowOf(PROJECT).nested?.order).toBe(1.5);
  });

  it('имя занято только у соседних, и закрытой', async () => {
    seedOuter();
    stand.seedOther({ uuid: testUuid('верхняя'), name: goal.name });
    expectOk(await act({ goalId: OUTER, ...done }));
    const again = { projectId: testUuid('второй'), goalId: OUTER, ...done };
    expectErr(await act({ ...again, lessons: [] }), 'PROJECT_NAME_TAKEN');
  });
});

describe('ход перенесённой вложенной', () => {
  const recordsOf = () =>
    stand.past
      .filter(({ name }) => name.startsWith('projects.project.'))
      .map(({ name, payload }) => ({ kind: name.split('.').at(-1), payload }));
  const began = { app: SCHOOL, happened: past(goal.day) };

  it('уроки были — начата днём самой цели, до закрытия', async () => {
    seedOuter();
    expectOk(await act({ goalId: OUTER, ...left }));
    expect(stand.repo.restoredOrThrow(PROJECT).step).toBe('started');
    expect(recordsOf()).toMatchObject([
      { kind: 'created', payload: { no: 1, ...began } },
      { kind: 'goalStarted', payload: { no: 2, ...began } },
      {
        kind: 'stopped',
        payload: { no: 3, app: SCHOOL, happened: past(left.closed.day) },
      },
    ]);
    expect(stand.told()).toEqual([]);
  });

  it('открытая — в работе: второй раз не начать, сдать, принять и выполнить можно', async () => {
    seedOuter();
    expectOk(await act({ goalId: OUTER }));
    expect(stand.told()).toEqual([]);
    const one = stand.repo.restoredOrThrow(PROJECT);
    expect(one.step).toBe('started');
    const again = expectErr(
      one.startGoal(VERA, T0),
      'PROJECT_GOAL_WRONG_STATE',
    );
    expect(again.payload).toEqual({ step: 'started' });
    expectOk(one.submitGoal({ ready: 'Сайт', where: 'сеть' }, VERA, T0));
    expectOk(one.acceptGoal({ words: 'Да', basis: 'own' }, {}, LEADER, T0));
    expect(one.step).toBe('accepted');
    expectOk(
      await send('completeProject', { projectId: PROJECT, words: 'Сдан' }),
    );
    expect(stand.repo.restoredOrThrow(PROJECT).step).toBe('done');
  });

  it('уроков нет — впереди; выполненная — done; у верхней хода нет', async () => {
    const ways: readonly (readonly [Partial<Input>, ProjectAr['step']])[] = [
      [{ goalId: OUTER, lessons: [] }, 'next'],
      [{ goalId: OUTER, lessons: [], ...left }, 'next'],
      [{ goalId: OUTER, ...done }, 'done'],
      [{}, undefined],
      [left, undefined],
    ];
    for (const [more, step] of ways) {
      stand = new AppTaskUcStand();
      seedOuter();
      expectOk(await act(more));
      expect(stand.repo.restoredOrThrow(PROJECT).step).toBe(step);
      expect(recordsOf().map(({ kind }) => kind)).not.toContain('goalStarted');
    }
  });

  it('оборвали после уроков — повтор заводит начатой', async () => {
    seedOuter();
    spyOn(stand.repo, 'save').mockRejectedValueOnce(new Error('сбой'));
    expectErr(await act({ goalId: OUTER, ...left }), 'SERVER_INTERNAL');
    await stand.events.put(stand.ctx.published);
    expect(expectOk(await act({ goalId: OUTER, ...left }))).toEqual(IMPORTED);
    expect(stand.tasks.saved).toHaveLength(2);
    expect(stand.repo.restoredOrThrow(PROJECT).step).toBe('started');
  });
});

describe('В23: повтор', () => {
  it('там же — imported: false, что бы ни стало с внешней', async () => {
    seedOuter();
    expectOk(await act({ goalId: OUTER, ...done }));
    await stand.events.put(stand.ctx.published);
    const written = stand.repo.saved.length;
    stand.givenGoal(OUTER, (g) => g.stop('Ушёл', LEADER, T0));
    expect(expectOk(await act({ goalId: OUTER }))).toEqual({
      ...{ projectId: PROJECT, imported: false },
    });
    expect(stand.repo.saved).toHaveLength(written);
  });

  it('стоит верхней или в другой цели — PROJECT_ID_TAKEN, в обе стороны', async () => {
    stand.seedGoals();
    stand.seedOther({ uuid: PROJECT });
    expectErr(await act({ goalId: OUTER, ...done }), 'PROJECT_ID_TAKEN');
    const projectId = GOALS.next;
    expectErr(await act({ projectId, ...done }), 'PROJECT_ID_TAKEN');
    const other = { projectId, goalId: GOALS.started, ...done };
    expectErr(await act(other), 'PROJECT_ID_TAKEN');
    stand.expectNothingWritten();
  });

  it('оборвали после уроков — повтор уроков не удваивает', async () => {
    seedOuter();
    spyOn(stand.repo, 'save').mockRejectedValueOnce(new Error('сбой'));
    expectErr(await act({ goalId: OUTER, ...done }), 'SERVER_INTERNAL');
    expect(stand.tasks.saved).toHaveLength(2);
    await stand.events.put(stand.ctx.published);
    expect(expectOk(await act({ goalId: OUTER, ...done }))).toEqual(IMPORTED);
    expect(stand.tasks.saved).toHaveLength(2);
  });
});

describe('В24: без уроков', () => {
  it('верхняя, открытая и закрытая, — без задач; повтор узнаёт её', async () => {
    stand.shut.add(POLIS);
    expect(expectOk(await act({ lessons: [], ...left }))).toEqual(IMPORTED);
    expect(rowOf(PROJECT).nested).toBeUndefined();
    expect(stand.tasks.saved).toEqual([]);
    // Истории на диске нет — сбой, как и с уроками.
    expectErr(await act({ lessons: [] }), 'SERVER_INTERNAL');
    await stand.events.put(stand.ctx.published);
    expect(expectOk(await act({ lessons: [] }))).toMatchObject({
      imported: false,
    });
  });
});

describe('живое школы', () => {
  const projects = [1, 2, 3, 4].map((no) => testUuid(`учебный ${no}`));
  const add = (projectId: string, no: number, more: object = {}) =>
    send('addGoal', {
      ...{ goalId: OUTER, projectId, name: `Проект ${no}` },
      ...{ result: 'Работает', managerId: OLEG, ...more },
    });
  const task = (no: number) => ({ kind: goal.kind, key: `урок ${no}` });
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
