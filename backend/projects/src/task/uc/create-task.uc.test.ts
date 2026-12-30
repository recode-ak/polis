import { beforeEach, describe, expect, it } from 'bun:test';
import { type Caller, GuestCaller } from 'dmg-core';
import type { Trace } from 'dmg-core/app';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import {
  ALIEN,
  as,
  fromApp,
  GULNARA,
  LEADER,
  noText,
  OLEG,
  oneLine,
  POLIS,
  PROJECT,
  T0,
  T1,
  TEAM,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { CreateTaskUc } from './create-task.uc';
import { OTHER_POLIS, TASK, TaskUcStand } from './task-uc.fixture';

let stand: TaskUcStand;
let uc: CreateTaskUc;
beforeEach(() => {
  stand = new TaskUcStand();
  uc = new CreateTaskUc(stand.deps, stand.module);
});

const VALID = { polisId: POLIS, text: 'Позвонить', assigneeId: OLEG };

const create = (
  by: string | Caller<{ uuid: string }> = VERA,
  input: object = {},
  trace: Trace = TEST_TRACE,
) =>
  uc.handle(
    { ...VALID, ...input },
    typeof by === 'string' ? as(by) : by,
    trace,
  );

/** Кого назвали — как есть: `VALID` называет исполнителя. */
const toList = (named: object) => {
  const { assigneeId: _, ...content } = VALID;
  return uc.handle({ ...content, ...named } as never, as(VERA), TEST_TRACE);
};

describe('CreateTaskUc', () => {
  it('рядовой член ставит задачу члену: она открыта, в истории — одна запись', async () => {
    const said = { taskId: TASK, due: '2026-12-01' };
    expect(expectOk(await create(VERA, said))).toEqual({ taskId: TASK });

    expect(stand.tasks.restoredOrThrow(TASK).details()).toEqual({
      ...{ taskId: TASK, polisId: POLIS, text: 'Позвонить', due: said.due },
      ...{ authorId: VERA, state: 'active', since: T1 },
      ...{ closed: undefined, goalId: undefined, people: undefined },
      assignee: { personId: OLEG, how: 'assigned', at: T1 },
    });
    expect(stand.ctx.published).toMatchObject([
      {
        name: 'projects.task.created',
        payload: { no: 1, at: T1, by: VERA, assigneeId: OLEG },
      },
    ]);
  });

  it('ставит и организатор; id и срок не названы — id даёт сервер, срока нет', async () => {
    const { taskId } = expectOk(await create(LEADER));
    expect(stand.tasks.restoredOrThrow(taskId).details().due).toBeUndefined();
  });

  it('участник, посторонний и гость задачу не ставят', async () => {
    for (const by of [GULNARA, ALIEN]) {
      expectErr(await create(by), 'ACCESS_DENIED');
    }
    expectErr(await create(new GuestCaller()), 'UNAUTHORIZED');
    stand.expectNothingWritten();
  });

  it('исполнитель — член, участник или сам автор', async () => {
    for (const assigneeId of [OLEG, GULNARA, VERA]) {
      const { taskId } = expectOk(await create(VERA, { assigneeId }));
      const task = stand.tasks.restoredOrThrow(taskId);
      expect(task.isAssignedTo(assigneeId)).toBe(true);
    }
  });

  it('исполнитель — посторонний или ушедший участник: TASK_PERSON_NOT_HERE', async () => {
    stand.gone(GULNARA);
    for (const assigneeId of [ALIEN, GULNARA]) {
      const res = await create(VERA, { assigneeId });
      const { payload } = expectErr(res, 'TASK_PERSON_NOT_HERE');
      expect(payload).toEqual({ personId: assigneeId });
    }
    stand.expectNothingWritten();
  });

  it('списку: ждёт, в истории — весь список; повторы схлопнуты', async () => {
    const personIds = [OLEG, GULNARA, OLEG];
    const { taskId } = expectOk(await toList({ personIds }));
    const { state, assignee, people } = stand.tasks
      .restoredOrThrow(taskId)
      .details();
    expect({ state, assignee, people }).toEqual({
      ...{ state: 'waiting', assignee: undefined },
      people: [{ personId: OLEG }, { personId: GULNARA }],
    });
    expect(stand.ctx.published).toMatchObject([
      { payload: { personIds: [OLEG, GULNARA] } },
    ]);
    expectOk(await toList({ personIds: [VERA] }));
  });

  it('в списке кого-то нет — первый из них, ничего не записано', async () => {
    const res = await toList({ personIds: [OLEG, ALIEN, testUuid('x')] });
    const { payload } = expectErr(res, 'TASK_PERSON_NOT_HERE');
    expect(payload).toEqual({ personId: ALIEN });
    stand.expectNothingWritten();
  });

  it('никого не назвал человек — TASK_PEOPLE_ABSENT, ничего не записано', async () => {
    expectErr(await toList({}), 'TASK_PEOPLE_ABSENT');
    stand.expectNothingWritten();
  });

  it('оба способа и пустой список — отказ ввода', async () => {
    const wrong = [
      { assigneeId: OLEG, personIds: [OLEG] },
      { personIds: [] },
      { personIds: ['x'] },
    ];
    for (const said of wrong) {
      const res = await toList(said);
      const { issues } = expectErr(res, 'INPUT_VALIDATION').payload;
      expect(issues.length).toBeGreaterThan(0);
    }
    stand.expectNothingWritten();
  });

  it('id занят задачей, и своей прошлой, или чужой историей — TASK_ID_TAKEN', async () => {
    stand.seedTask();
    await stand.recordOf(PROJECT);
    for (const taskId of [TASK, PROJECT]) {
      const { payload } = expectErr(
        await create(VERA, { taskId }),
        'TASK_ID_TAKEN',
      );
      expect(payload).toEqual({ taskId });
    }
    stand.expectNothingWritten();
  });

  it('хозяин полиса — другое приложение: отказ; из хозяина и командой polis — можно', async () => {
    stand.owners = { [POLIS]: 'u7-dev' };
    const res = await create(VERA, {}, fromApp('open-school'));
    const { payload } = expectErr(res, 'POLIS_OWNER_APP_OTHER');
    expect(payload).toEqual({ ownerApp: 'u7-dev' });
    stand.expectNothingWritten();

    expectOk(await create(VERA, {}, fromApp('u7-dev')));
    expectOk(await create(VERA, {}, fromApp('cli')));
  });

  it('закрытый полис задач не берёт — POLIS_CLOSED', async () => {
    stand.closePolis();
    expectErr(await create(), 'POLIS_CLOSED');
    stand.expectNothingWritten();
  });

  it('порядок отказов: право, id, хозяин, закрыт полис, человек', async () => {
    stand.closePolis();
    stand.seedTask();
    const wrong = { taskId: TASK, assigneeId: ALIEN };
    expectErr(await create(ALIEN, wrong), 'ACCESS_DENIED');
    expectErr(await create(VERA, wrong), 'TASK_ID_TAKEN');
    const free = { taskId: testUuid('free'), assigneeId: ALIEN };
    expectErr(await create(VERA, free), 'POLIS_CLOSED');
    stand.members(VERA, OLEG);
    stand.owners = { [POLIS]: 'u7-dev' };
    const other = fromApp('open-school');
    expectErr(await create(VERA, wrong, other), 'TASK_ID_TAKEN');
    expectErr(await create(VERA, free, other), 'POLIS_OWNER_APP_OTHER');
  });

  it('в цель, и со стадиями: в задаче — id, в истории — и имя на тот день', async () => {
    // У `PROJECT` стадия в плане, у соседней цели — ни одной.
    stand.seed();
    const bare = stand.seedOther({ name: 'Касса' });
    const goals = [
      { projectId: PROJECT, name: 'open-polis' },
      { projectId: bare.uuid, name: 'Касса' },
    ];
    for (const { projectId } of goals) {
      const made = expectOk(await create(VERA, { goalId: projectId }));
      const task = stand.tasks.restoredOrThrow(made.taskId);
      expect(task.goalId).toBe(projectId);
    }
    expect(stand.ctx.published).toMatchObject(
      goals.map((goal) => ({ payload: { goal } })),
    );
    expect(stand.repo.saved).toEqual([]);
  });

  it('цели нет, это проект — своего полиса и родителя, — чужая, закрыта: свой отказ', async () => {
    stand.seed({ ownPolisId: POLIS });
    const [far, team, shut] = [testUuid('far'), testUuid('t'), testUuid('s')];
    stand.seedOther({ uuid: far, polisId: OTHER_POLIS });
    stand.seedOther({ uuid: team, ownPolisId: TEAM });
    stand.seedOther({ uuid: shut }, (p) => p.cancel('так', LEADER, T0));
    const none = testUuid('nothing');
    const wrong = [
      [none, 'PROJECT_NOT_FOUND', { projectId: none }],
      [PROJECT, 'PROJECT_HAS_OWN_POLIS', { ownPolisId: POLIS }],
      [team, 'PROJECT_HAS_OWN_POLIS', { ownPolisId: TEAM }],
      [far, 'TASK_GOAL_ELSEWHERE', { polisId: OTHER_POLIS }],
      [shut, 'PROJECT_CLOSED', { state: 'stopped', cancelled: true }],
    ] as const;
    for (const [goalId, code, payload] of wrong) {
      const res = expectErr(await create(VERA, { goalId }), code);
      expect(res.payload as object).toEqual(payload);
    }
    stand.expectNothingWritten();
  });

  it('повтор, когда цель уже закрыли, слышит «id занят»', async () => {
    stand.seed();
    const said = { taskId: TASK, goalId: PROJECT };
    expectOk(await create(VERA, said));
    stand.given((p) => p.stop('так', LEADER, T0));
    expectErr(await create(VERA, said), 'TASK_ID_TAKEN');
  });

  it('с целью: право, есть ли она, id, закрыт полис, цель, человек', async () => {
    stand.seedTask();
    const none = { goalId: PROJECT, taskId: TASK, assigneeId: ALIEN };
    expectErr(await create(ALIEN, none), 'ACCESS_DENIED');
    expectErr(await create(VERA, none), 'PROJECT_NOT_FOUND');
    stand.seed();
    stand.given((p) => p.stop('так', LEADER, T0));
    expectErr(await create(VERA, none), 'TASK_ID_TAKEN');
    const free = { goalId: PROJECT, assigneeId: ALIEN };
    expectErr(await create(VERA, free), 'PROJECT_CLOSED');
    stand.closePolis();
    expectErr(await create(VERA, free), 'POLIS_CLOSED');
    stand.expectNothingWritten();
  });

  it('два нарушения сразу: хозяин, закрыт полис, проект, чужая, закрыта', async () => {
    const [far, shut] = [testUuid('far'), testUuid('s')];
    const closed = { uuid: far, polisId: OTHER_POLIS, ownPolisId: TEAM };
    stand.seedOther(closed, (p) => p.stop('так', LEADER, T0));
    const elsewhere = { uuid: shut, polisId: OTHER_POLIS };
    stand.seedOther(elsewhere, (p) => p.stop('так', LEADER, T0));
    const project = { goalId: far };
    expectErr(await create(VERA, project), 'PROJECT_HAS_OWN_POLIS');
    expectErr(await create(VERA, { goalId: shut }), 'TASK_GOAL_ELSEWHERE');

    stand.owners = { [POLIS]: 'u7-dev' };
    stand.closePolis();
    const other = fromApp('open-school');
    expectErr(await create(VERA, {}, other), 'POLIS_OWNER_APP_OTHER');
    expectErr(await create(VERA, project, fromApp('cli')), 'POLIS_CLOSED');
    stand.expectNothingWritten();
  });

  it('что сделать — одна непустая строка, срок — день', async () => {
    const issues = async (input: object) =>
      expectErr(await create(VERA, input), 'INPUT_VALIDATION').payload.issues;
    expect(await issues({ text: ' ' })).toEqual([noText('text')]);
    expect(await issues({ text: 'Раз\nдва' })).toEqual([oneLine('text')]);
    expect(await issues({ due: 'завтра' })).toMatchObject([{ path: 'due' }]);
    stand.expectNothingWritten();
  });
});
