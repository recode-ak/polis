import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import {
  as,
  fromApp,
  GOALS,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { createProjectsModule } from '../../projects.module';
import { TASK, TaskUcStand } from './task-uc.fixture';

// Задача без людей: её ведёт агент по поручению Веры, рядового члена. Полис
// ведёт u7-dev.

const OWNER = 'u7-dev';
const reason = 'Больше не нужно';
const text = 'Команда polis goal';

let stand: TaskUcStand;
beforeEach(() => {
  stand = new TaskUcStand();
  stand.seedGoals({});
  stand.owners = { [POLIS]: OWNER };
});

const act = (uc: string, input: object, app = 'agent', by = VERA) =>
  createProjectsModule(stand.deps).dispatch(
    { uc, input } as never,
    as(by),
    fromApp(app),
  );
const create = (more: object = {}, app?: string) =>
  act('createTask', { taskId: TASK, polisId: POLIS, text, ...more }, app);

type Row = Readonly<Record<string, unknown>>;
const get = async () =>
  expectOk(await act('getTask', { taskId: TASK })) as unknown as Row;

describe('задача без людей: её ведёт агент', () => {
  it('завёл, изменил и закрыл со словами: в каждой записи человек и agent', async () => {
    expectOk(await create({ goalId: GOALS.started }));
    expectOk(await act('changeTask', { taskId: TASK, due: '2027-01-15' }));
    expectOk(await act('completeTask', { taskId: TASK, words: 'Собрана' }));

    const mark = { by: VERA, agent: true };
    expect(stand.recorded()).toMatchObject([
      { kind: 'projects.task.created', personIds: [], ...mark },
      { kind: 'projects.task.changed', ...mark },
      { kind: 'projects.task.completed', ...mark },
    ]);
    const state = JSON.stringify(stand.stored());
    expect(state).not.toContain('agent');
  });

  it('открытая: agent есть, vacant нет; закрытая — по-прежнему agent', async () => {
    expectOk(await create());
    expect(await get()).toMatchObject({
      ...{ state: 'waiting', people: [], agent: true, vacant: false },
      author: { personId: VERA },
    });
    expectOk(await act('cancelTask', { taskId: TASK, reason }));
    expect(await get()).toMatchObject({ state: 'cancelled', agent: true });
  });

  it('обычная задача — без отметки', async () => {
    stand.seedTask();
    expect(await get()).not.toHaveProperty('agent');
  });

  it('нет ни в «На мне», ни в «Я поручил»; среди задач полиса есть', async () => {
    expectOk(await create());
    for (const uc of ['listPersonTasks', 'listAuthoredTasks']) {
      const mine = expectOk(await act(uc, { personId: VERA })) as unknown;
      expect(mine).toEqual([]);
    }
    const all = expectOk(await act('listTasks', { polisId: POLIS })) as unknown;
    expect(all).toMatchObject([{ taskId: TASK, agent: true }]);
  });

  it('открытая не даёт сдать цель', async () => {
    expectOk(await create({ goalId: GOALS.started }));
    const sent = { ready: 'Макет', where: 'figma' };
    const input = { projectId: GOALS.started, ...sent };
    expectErr(
      await act('submitGoal', input, 'agent', LEADER),
      'PROJECT_INSIDE_OPEN',
    );
  });

  it.each(['completeTask', 'cancelTask'])(
    '%s из приложения: автор и организатор могут, другой член — нет',
    async (uc) => {
      const input = { taskId: TASK, ...(uc === 'cancelTask' && { reason }) };
      expectOk(await create());
      expectErr(await act(uc, input, OWNER, OLEG), 'ACCESS_DENIED');
      expectOk(await act(uc, input, OWNER));
      expect(stand.recorded().at(-1)).not.toHaveProperty('agent');
    },
  );

  it('автор вышел из полиса — закрывает организатор', async () => {
    expectOk(await create());
    stand.members(LEADER, MARAT, OLEG);
    const input = { taskId: TASK };
    expectErr(await act('completeTask', input), 'ACCESS_DENIED');
    expectOk(await act('completeTask', input, 'agent', MARAT));
  });
});

describe('с людьми агент задач не ведёт', () => {
  it.each([{ assigneeId: OLEG }, { personIds: [VERA] }])(
    'назвал людей: %p — отказ',
    async (people) => {
      expectErr(await create(people), 'PROJECT_BY_PERSON_ONLY');
      stand.expectNothingWritten();
      expectOk(await create(people, OWNER));
    },
  );

  it('людей не назвал человек — TASK_PEOPLE_ABSENT, и из приложения-хозяина', async () => {
    expectErr(await create({}, OWNER), 'TASK_PEOPLE_ABSENT');
    expectErr(await create({}, 'cli'), 'TASK_PEOPLE_ABSENT');
    stand.expectNothingWritten();
  });

  it.each([
    ['changeTask', { text: 'Иначе' }],
    ['cancelTask', { reason }],
  ])('%s чужой, с исполнителем — отказ', async (uc, more) => {
    stand.seedTask({ assigneeId: VERA });
    const input = { taskId: TASK, ...more };
    expectErr(await act(uc, input), 'PROJECT_BY_PERSON_ONLY');
    stand.expectNothingWritten();
    expectOk(await act(uc, input, OWNER));
  });

  it('человек поручил её другому — обычная, и агент её больше не ведёт', async () => {
    expectOk(await create());
    const given = { taskId: TASK, assigneeId: OLEG, reason: 'Нужны руки' };
    expectOk(await act('assignTask', given, OWNER));

    const task = await get();
    expect(task).toMatchObject({ state: 'active' });
    expect(task).not.toHaveProperty('agent');
    const input = { taskId: TASK };
    const late = { ...input, text: 'Иначе' };
    expectErr(await act('changeTask', late), 'PROJECT_BY_PERSON_ONLY');
    // Автором закрывают только ту, где людей нет.
    expectErr(await act('completeTask', input, OWNER), 'ACCESS_DENIED');
    expectOk(await act('completeTask', input, OWNER, OLEG));
  });
});

describe('задачу человека агент только выполняет — если она на нём одном', () => {
  const done = { taskId: TASK, words: 'Позвонил, ждут макет' };

  it('он исполнитель — выполнена: в записи человек и agent, слова его', async () => {
    stand.seedTask({ assigneeId: VERA });
    expectOk(await act('completeTask', done));
    expect(stand.recorded()).toMatchObject([
      { kind: 'projects.task.completed', by: VERA, agent: true },
    ]);
    const task = await get();
    expect(task).toMatchObject({
      ...{ state: 'done', assignee: { person: { personId: VERA } } },
      closed: { by: { personId: VERA }, words: { text: done.words } },
    });
    expect(task).not.toHaveProperty('agent');
  });

  it('взял сам из списка, где был один, — тоже', async () => {
    stand.seedTask({ personIds: [VERA] }, (task) => task.take(VERA, 0));
    expectOk(await act('completeTask', done));
  });

  it.each([
    ['на другом', { assigneeId: OLEG }, VERA],
    ['на другом, а он организатор', { assigneeId: OLEG }, MARAT],
    ['ещё не взята', { personIds: [MARAT] }, MARAT],
  ])('%s — отказ', async (_, people, by) => {
    stand.seedTask(people);
    const res = await act('completeTask', done, 'agent', by);
    expect(res.ok).toBe(false);
    stand.expectNothingWritten();
  });

  it('взял из списка, где есть ещё кто-то, — отказ; из приложения — можно', async () => {
    stand.seedTask({ personIds: [VERA, OLEG] }, (task) => task.take(VERA, 0));
    expectErr(await act('completeTask', done), 'PROJECT_BY_PERSON_ONLY');
    stand.expectNothingWritten();
    expectOk(await act('completeTask', done, OWNER));
  });
});
