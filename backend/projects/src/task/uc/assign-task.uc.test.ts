import { beforeEach, describe, expect, it } from 'bun:test';
import type { TaskAr } from '@polis/domain/projects';
import { GuestCaller } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  ALIEN,
  as,
  fromApp,
  GULNARA,
  LEADER,
  MARAT,
  noText,
  OLEG,
  POLIS,
  T0,
  T1,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { AssignTaskUc } from './assign-task.uc';
import { TASK, TaskUcStand } from './task-uc.fixture';

let stand: TaskUcStand;
let uc: AssignTaskUc;
beforeEach(() => {
  stand = new TaskUcStand();
  uc = new AssignTaskUc(stand.deps, stand.module);
});

const reason = 'Олег занят';
const PAIR = { personIds: [OLEG, GULNARA] };
const assign = (named: object, by = VERA, app?: string) =>
  uc.handle({ taskId: TASK, reason, ...named } as never, as(by), fromApp(app));
const seen = () => {
  const { state, assignee, people } = stand.tasks
    .restoredOrThrow(TASK)
    .details();
  return { state, assignee, people };
};
const taken = (by: string) => (task: TaskAr) => task.take(by, T0);

describe('AssignTaskUc', () => {
  it('другой исполнитель: с этого мига, в истории — кто, почему и кто был', async () => {
    stand.seedTask();
    expect(expectOk(await assign({ assigneeId: GULNARA }))).toEqual({});
    expect(seen()).toEqual({
      state: 'active',
      assignee: { personId: GULNARA, how: 'assigned', at: T1 },
      people: undefined,
    });
    expect(stand.ctx.published).toMatchObject([
      {
        name: 'projects.task.assigned',
        payload: {
          ...{ no: 2, at: T1, by: VERA, reason, assigneeId: GULNARA },
          was: { assigneeId: OLEG },
        },
      },
    ]);
  });

  it('список вместо исполнителя, и с ним самим: снят, ждёт; повторы схлопнуты', async () => {
    stand.seedTask();
    expectOk(await assign({ personIds: [OLEG, GULNARA, OLEG] }));
    expect(seen()).toEqual({
      ...{ state: 'waiting', assignee: undefined },
      people: [{ personId: OLEG }, { personId: GULNARA }],
    });
  });

  it('автор и любой организатор — можно; исполнитель, названный и гость — нет', async () => {
    stand.seedTask(PAIR, taken(OLEG));
    for (const by of [OLEG, GULNARA, ALIEN]) {
      const res = await assign({ assigneeId: LEADER }, by);
      const { payload } = expectErr(res, 'ACCESS_DENIED');
      expect(payload).toMatchObject({ rule: 'canAssign' });
    }
    const input = { taskId: TASK, reason, assigneeId: LEADER };
    const guest = await uc.handle(input, new GuestCaller(), fromApp());
    expectErr(guest, 'UNAUTHORIZED');
    stand.expectNothingWritten();

    for (const by of [VERA, LEADER, MARAT]) {
      stand.seedTask();
      expectOk(await assign({ assigneeId: GULNARA }, by));
    }
  });

  it('автор вышел — не меняет; организатор назначает и себя', async () => {
    stand.seedTask();
    stand.members(LEADER, MARAT, OLEG);
    expectErr(await assign({ assigneeId: GULNARA }), 'ACCESS_DENIED');
    expectOk(await assign({ assigneeId: MARAT }, MARAT));
  });

  it('повтор — TASK_NOTHING_CHANGED, событие одно', async () => {
    for (const named of [{ assigneeId: GULNARA }, PAIR]) {
      stand = new TaskUcStand();
      uc = new AssignTaskUc(stand.deps, stand.module);
      stand.seedTask();
      expectOk(await assign(named));
      const before = stand.stored();
      expectErr(await assign(named), 'TASK_NOTHING_CHANGED');
      expect(stand.stored()).toEqual(before);
      expect(stand.ctx.published).toHaveLength(1);
    }
  });

  it('повтор тем же списком, когда уже взяли, взявшего не снимает', async () => {
    stand.seedTask(PAIR, taken(GULNARA));
    const personIds = [GULNARA, OLEG];
    expectErr(await assign({ personIds }), 'TASK_NOTHING_CHANGED');
    expectErr(await assign({ assigneeId: GULNARA }), 'TASK_NOTHING_CHANGED');
    expect(seen().assignee).toMatchObject({ personId: GULNARA, how: 'taken' });
    stand.expectNothingWritten();
  });

  it('кого-то из названных нет — первый из них', async () => {
    stand.seedTask();
    const cases = [
      [{ assigneeId: ALIEN }, ALIEN],
      [{ personIds: [GULNARA, ALIEN, testUuid('x')] }, ALIEN],
    ] as const;
    for (const [named, personId] of cases) {
      const res = expectErr(await assign(named), 'TASK_PERSON_NOT_HERE');
      expect(res.payload).toEqual({ personId });
    }
    stand.expectNothingWritten();
  });

  it('закрытой, и на ушедшего, — TASK_CLOSED', async () => {
    stand.seedTask({}, (task) => task.complete(OLEG, T0));
    stand.gone(GULNARA);
    for (const assigneeId of [GULNARA, OLEG, LEADER]) {
      const { payload } = expectErr(
        await assign({ assigneeId }),
        'TASK_CLOSED',
      );
      expect(payload).toEqual({ state: 'done' });
    }
    stand.expectNothingWritten();
  });

  it('оба способа, ни одного, пустой список, без причины — отказ ввода', async () => {
    stand.seedTask();
    const wrong = [
      { assigneeId: GULNARA, ...PAIR },
      {},
      { personIds: [] },
      { assigneeId: GULNARA, reason: undefined },
    ];
    for (const named of wrong) {
      expectErr(await assign(named), 'INPUT_VALIDATION');
    }
    const blank = await assign({ assigneeId: GULNARA, reason: ' ' });
    const { issues } = expectErr(blank, 'INPUT_VALIDATION').payload;
    expect(issues).toEqual([noText('reason')]);
    stand.expectNothingWritten();
  });

  it('порядок: ввод, задача, право, хозяин, человек, закрыта, то же', async () => {
    const other = 'open-school';
    const alien = { assigneeId: ALIEN };
    expectErr(await assign({}, ALIEN), 'INPUT_VALIDATION');
    expectErr(await assign(alien, ALIEN), 'TASK_NOT_FOUND');
    stand.seedTask();
    stand.owners = { [POLIS]: 'u7-dev' };
    expectErr(await assign(alien, OLEG, other), 'ACCESS_DENIED');
    expectErr(await assign(alien, VERA, other), 'POLIS_OWNER_APP_OTHER');
    expectErr(await assign(alien, VERA, 'cli'), 'TASK_PERSON_NOT_HERE');
    // Нынешний исполнитель вышел: «его нет» раньше, чем «он же и был».
    stand.members(LEADER, VERA, MARAT);
    const same = { assigneeId: OLEG };
    expectErr(await assign(same, VERA, 'cli'), 'TASK_PERSON_NOT_HERE');
    stand.seedTask({}, (task) => task.complete(OLEG, T0));
    expectErr(await assign(same, VERA, other), 'POLIS_OWNER_APP_OTHER');
    expectErr(await assign(same, VERA, 'cli'), 'TASK_CLOSED');
    stand.expectNothingWritten();
  });
});
