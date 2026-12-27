import { beforeEach, describe, expect, it } from 'bun:test';
import { Acceptors, Company, type ProjectAr } from '@polis/domain/projects';
import {
  type Caller,
  type DomainError,
  GuestCaller,
  type Identified,
  type Result,
} from 'dmg-core';
import { expectErr, expectOk } from 'dmg-core/testing';
import {
  ALIEN,
  as,
  fromApp,
  GULNARA,
  LEADER,
  MARAT,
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
import { OTHER_POLIS, TASK, TaskUcStand } from './task-uc.fixture';
import { TurnIntoGoalUc } from './turn-into-goal.uc';

const TEXT = 'Позвонить в типографию';
const VALID = { taskId: TASK, result: 'Тираж напечатан', managerId: VERA };
const DUE = '2027-02-01';
const reason = 'так';

let stand: TaskUcStand;
let uc: TurnIntoGoalUc;
beforeEach(() => {
  stand = new TaskUcStand();
  uc = new TurnIntoGoalUc(stand.deps, stand.module);
});

const turn = (
  input: object = {},
  by: string | Caller<Identified> = MARAT,
  app?: string,
) =>
  uc.handle(
    { ...VALID, ...input },
    typeof by === 'string' ? as(by) : by,
    fromApp(app),
  );
const turned = async (input: object = {}) => expectOk(await turn(input));
const task = () => stand.tasks.restoredOrThrow(TASK).snapshot();
const goalOf = (projectId: string) =>
  stand.repo.restoredOrThrow(projectId).snapshot();
/** Задача уже цель, а цели нет: запись цели сорвалась. */
const broken = async (input: object = {}) => {
  const { repo } = stand;
  repo.save = async () => {
    throw new Error('диск полон');
  };
  expectErr(await turn(input), 'SERVER_INTERNAL');
  Reflect.deleteProperty(repo, 'save');
  return task().closed?.projectId ?? '';
};

describe('TurnIntoGoalUc', () => {
  it('задача закрыта, в «Текущих» — цель; обе записи ссылаются друг на друга', async () => {
    stand.seedTask({ due: DUE });
    const { projectId } = await turned();

    expect(projectId).not.toBe(TASK);
    const closed = { by: MARAT, at: T1, projectId };
    expect(task()).toMatchObject({
      ...{ state: 'became', closed: { record: 2, ...closed } },
      assignee: { personId: OLEG, how: 'assigned', at: T0 },
    });
    const goal = goalOf(projectId);
    expect(goal).toMatchObject({
      ...{ uuid: projectId, polisId: POLIS, name: TEXT, managerId: VERA },
      ...{ result: VALID.result, due: DUE, firstDue: DUE, current: true },
      ...{ state: 'open', stages: [], createdAt: T1 },
    });
    for (const field of ['customer', 'acceptorId', 'ownPolisId', 'fromTask']) {
      expect(JSON.stringify(goal)).not.toContain(field);
    }
    const head = { at: T1, by: MARAT };
    expect(stand.ctx.published).toMatchObject([
      {
        name: 'projects.task.became',
        payload: { ...head, no: 2, projectId },
      },
      {
        name: 'projects.project.created',
        payload: {
          ...{ ...head, no: 1, name: TEXT, managerId: VERA, current: true },
          fromTask: { taskId: TASK, text: TEXT },
        },
      },
    ]);
  });

  it('имя и срок: названы, не названы, срок снят', async () => {
    for (const [input, name, due] of [
      [{ name: 'Тираж', due: '2027-03-01' }, 'Тираж', '2027-03-01'],
      [{}, TEXT, DUE],
      [{ name: 'Без срока', due: null }, 'Без срока', undefined],
    ] as const) {
      stand.seedTask({ due: DUE });
      const { projectId } = await turned(input);
      const goal = goalOf(projectId);
      expect([goal.name, goal.due]).toEqual([name, due]);
    }
    expect(JSON.stringify(stand.ctx.published.at(-1))).not.toContain('due');
  });

  it('ждущую — тоже: список и отказы остаются в ней', async () => {
    const personIds = [OLEG, GULNARA];
    const before = stand
      .seedTask({ personIds }, (one) => one.decline(reason, OLEG, T0))
      .snapshot();
    await turned();
    expect(task().people).toEqual(before.people);
    expect(task().people).toHaveLength(2);
    expect(await stand.tasks.findOpenByPerson(GULNARA)).toEqual([]);
  });

  it('организатор — можно; автор, исполнитель, посторонний, гость — нет', async () => {
    stand.seedTask();
    for (const by of [VERA, OLEG, ALIEN]) {
      const { payload } = expectErr(await turn({}, by), 'ACCESS_DENIED');
      expect(payload).toMatchObject({ rule: 'canOrganize' });
    }
    const guest = new GuestCaller<Identified>();
    expectErr(await turn({}, guest), 'UNAUTHORIZED');
    stand.expectNothingWritten();
    await turned({ managerId: LEADER });
  });

  it('пустое имя и результат, две строки в имени — отказ ввода', async () => {
    stand.seedTask();
    const issues = async (input: object) =>
      expectErr(await turn(input), 'INPUT_VALIDATION').payload.issues;
    expect(await issues({ name: ' ' })).toEqual([noText('name')]);
    expect(await issues({ name: 'раз\nдва' })).toEqual([oneLine('name')]);
    expect(await issues({ result: '' })).toEqual([noText('result')]);
    stand.expectNothingWritten();
  });

  it('имя занято, и закрытым делом, — отказ, задача открыта', async () => {
    stand.seedTask();
    stand.seedOther({ name: TEXT }, (p) => p.stop(reason, LEADER, T0));
    for (const input of [{}, { name: TEXT.toUpperCase() }]) {
      expectErr(await turn(input), 'PROJECT_NAME_TAKEN');
    }
    expect(task().state).toBe('active');
    stand.expectNothingWritten();
  });

  it('повтор — TASK_CLOSED с id цели, и под другим именем; второй цели нет', async () => {
    stand.seedTask();
    const { projectId } = await turned();
    for (const input of [{}, { name: 'Иначе' }]) {
      const { payload } = expectErr(await turn(input), 'TASK_CLOSED');
      expect(payload).toEqual({ state: 'became', projectId });
    }
    expect([stand.repo.saved.length, stand.tasks.saved.length]).toEqual([1, 1]);
    expect(stand.ctx.published).toHaveLength(2);
  });

  it('повтор, когда цель закрыта, передана или стала проектом, — тоже TASK_CLOSED', async () => {
    const acceptors = new Acceptors(new Company({ members: [] }), []);
    const said = { reason, acceptors };
    const polis = { polisId: OTHER_POLIS, name: 'gis-expert' };
    const ownPolis = { polisId: TEAM, name: 'Команда' };
    stand.seedTask();
    const { projectId } = await turned();
    const fresh = goalOf(projectId);
    const acts: ((project: ProjectAr) => Result<void, DomainError>)[] = [
      (project) => project.stop(reason, LEADER, T1),
      (project) =>
        project.transfer({ ...said, polis, fromName: 'u7-dev' }, LEADER, T1),
      (project) =>
        project.giveOwnPolis(
          { ...said, ownPolis, managerId: VERA },
          LEADER,
          T1,
        ),
    ];
    for (const act of acts) {
      stand.repo.seed(fresh);
      const project = stand.repo.restoredOrThrow(projectId);
      expectOk(act(project));
      stand.repo.seed(project.snapshot());
      const { payload } = expectErr(await turn(), 'TASK_CLOSED');
      expect(payload).toEqual({ state: 'became', projectId });
    }
    expect(stand.repo.saved).toHaveLength(1);
  });

  it('порядок: ввод, задача, право, хозяин, закрыта, в цели, полис, руководитель, имя', async () => {
    const other = 'open-school';
    const goal = { projectId: PROJECT, name: 'open-polis' };
    const stranger = { managerId: ALIEN };
    expectErr(await turn({ result: '' }, OLEG), 'INPUT_VALIDATION');
    expectErr(await turn(stranger, OLEG), 'TASK_NOT_FOUND');

    // Нарушено всё разом; каждый шаг снимает одно.
    stand.seedOther({ name: TEXT });
    stand.owners = { [POLIS]: 'u7-dev' };
    stand.closePolis();
    stand.seedTask({ goal }, (one) => one.complete(OLEG, T0));
    expectErr(await turn(stranger, OLEG, other), 'ACCESS_DENIED');
    expectErr(await turn(stranger, MARAT, other), 'POLIS_OWNER_APP_OTHER');
    const closed = expectErr(await turn(stranger, MARAT, 'cli'), 'TASK_CLOSED');
    expect(closed.payload).toStrictEqual({ state: 'done' });
    stand.seedTask({ goal });
    const inside = expectErr(
      await turn(stranger, MARAT, 'cli'),
      'TASK_INSIDE_GOAL',
    );
    expect(inside.payload).toEqual({ goalId: PROJECT });
    stand.seedTask();
    expectErr(await turn(stranger, MARAT, 'cli'), 'POLIS_CLOSED');
    stand.members(LEADER, MARAT, VERA);
    const { payload } = expectErr(
      await turn(stranger, MARAT, 'cli'),
      'PROJECT_MANAGER_NOT_MEMBER',
    );
    expect(payload).toEqual(stranger);
    expectErr(await turn({}, MARAT, 'cli'), 'PROJECT_NAME_TAKEN');
    stand.expectNothingWritten();
    expectOk(await turn({ name: 'Тираж' }, MARAT, 'cli'));
  });
});

describe('цель не записалась', () => {
  it('задача уже закрыта с id; повтор под другим именем заводит цель с ним, третий — TASK_CLOSED', async () => {
    stand.seedTask({ due: DUE });
    const projectId = await broken();
    expect(stand.repo.saved).toEqual([]);
    expect(stand.ctx.published).toMatchObject([
      { name: 'projects.task.became', payload: { projectId } },
    ]);
    const before = task();
    expect(before.state).toBe('became');

    expect(await turned({ name: 'Тираж' })).toEqual({ projectId });
    expect(goalOf(projectId)).toMatchObject({
      ...{ name: 'Тираж', due: DUE, current: true },
    });
    expect(task()).toEqual(before);
    expect(stand.tasks.saved).toHaveLength(1);
    expect(stand.ctx.published.slice(1)).toMatchObject([
      {
        name: 'projects.project.created',
        payload: { fromTask: { taskId: TASK, text: TEXT } },
      },
    ]);

    const { payload } = expectErr(await turn(), 'TASK_CLOSED');
    expect(payload).toEqual({ state: 'became', projectId });
  });

  it('имя тем временем заняли — отказ, с другим проходит; правила те же', async () => {
    stand.seedTask();
    const projectId = await broken();
    stand.seedOther({ name: TEXT });
    expectErr(await turn(), 'PROJECT_NAME_TAKEN');
    expectErr(await turn({ managerId: ALIEN }), 'PROJECT_MANAGER_NOT_MEMBER');
    expectErr(await turn({}, VERA), 'ACCESS_DENIED');
    expect(stand.repo.saved).toEqual([]);
    expect(await turned({ name: 'Тираж' })).toEqual({ projectId });
  });
});
