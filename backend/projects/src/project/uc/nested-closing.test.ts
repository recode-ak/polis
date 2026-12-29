import { beforeEach, describe, expect, it } from 'bun:test';
import { TaskAr } from '@polis/domain/projects';
import { type Caller, type Identified, SystemCaller } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { createProjectsModule } from '../../projects.module';
import {
  as,
  fromApp,
  GOALS,
  LEADER,
  MARAT,
  OLEG,
  OUTER,
  POLIS,
  PROJECT,
  ProjectUcStand,
  T0,
  T1,
  TEAM,
  VERA,
} from './project-uc.fixture';

// Прежние действия над внешней и вложенной: закрыть, передать, дать свой полис,
// изменить. Вера ведёт внешнюю, Олег — то, что в ней; Марат — организатор.

const APP = 'open-school';
const reason = 'Передумали';
const sent = { ready: 'Макет', where: 'figma' };
/** Внук: стоит в той, что в работе. */
const DEEP = testUuid('goal-deep');

let stand: ProjectUcStand;
beforeEach(() => {
  stand = new ProjectUcStand();
  stand.team();
});

const job = { module: 'lessons', kind: 'job', name: 'endLesson' } as const;
const nobody = new SystemCaller<Identified>(job);

const send = (
  uc: string,
  input: object,
  caller: Caller<Identified>,
  app?: string,
) =>
  createProjectsModule(stand.deps).dispatch(
    { uc, input } as never,
    caller,
    fromApp(app),
  );
const act = (uc: string, input: object = {}, by = MARAT) =>
  send(uc, { projectId: OUTER, ...input }, as(by));
/** Приложение-хозяин, человека за ним нет. */
const alone = (uc: string, projectId: string, input: object = {}, app = APP) =>
  send(uc, { projectId, ...input }, nobody, app);

const rowOf = (projectId: string) =>
  stand.repo.restoredOrThrow(projectId).snapshot();
const states = () =>
  [OUTER, ...Object.values(GOALS), DEEP].map((id) => rowOf(id).state);

const seedDeep = () =>
  stand.seedOther({
    ...{ uuid: DEEP, name: 'Цены', managerId: OLEG },
    inside: { goal: { projectId: GOALS.started, name: 'Каталог' }, order: 1 },
  });
/** Открытая задача Марата в названной цели; не названа — в полисе. */
const seedTask = (goalId?: string) => {
  const task = TaskAr.create(
    {
      ...{ uuid: testUuid('task'), polisId: POLIS, text: 'Позвонить' },
      ...{
        assigneeId: MARAT,
        ...(goalId && { goal: { projectId: goalId, name: 'Ц' } }),
      },
    },
    LEADER,
    T0,
  );
  stand.tasks.seed(expectOk(task).snapshot());
};
/** Сданную приняли, остальные закрыли: внутри открытого нет. */
const settle = () => {
  const yes = { words: 'Да', basis: 'own' } as const;
  stand.givenGoal(GOALS.submitted, (g) => g.acceptGoal(yes, {}, VERA, T0));
  for (const id of [GOALS.next, GOALS.started]) {
    stand.givenGoal(id, (g) => g.stop('так', LEADER, T0));
  }
};

describe('В4: выполнить внешнюю', () => {
  it('вложенная открыта — PROJECT_INSIDE_OPEN: названы прямые, внуки — нет', async () => {
    stand.seedGoals();
    seedDeep();
    const res = await act('completeProject', { words: 'Готово' });
    const { payload } = expectErr(res, 'PROJECT_INSIDE_OPEN');
    expect(payload).toEqual({
      ...{ polises: [], tasks: [] },
      projects: [
        { projectId: GOALS.next, name: 'Меню' },
        { projectId: GOALS.started, name: 'Каталог' },
        { projectId: GOALS.submitted, name: 'Поиск' },
      ],
    });
    stand.expectNothingWritten();
  });

  it('есть принятая — закрывается без слов', async () => {
    stand.seedGoals();
    settle();
    expect(expectOk(await act('completeProject'))).toEqual({});
    expect(rowOf(OUTER).state).toBe('completed');
    expect(stand.recorded()).toMatchObject([{ kind: 'completed', by: MARAT }]);
  });

  it('все остановлены — просит слова, total: 0', async () => {
    stand.seedGoals();
    for (const id of Object.values(GOALS)) {
      stand.givenGoal(id, (g) => g.stop('так', LEADER, T0));
    }
    const res = await act('completeProject');
    const { payload } = expectErr(res, 'PROJECT_STAGES_NOT_ACCEPTED');
    expect(payload).toEqual({ accepted: 0, total: 0 });
    expectOk(await act('completeProject', { words: 'Хватит' }));
  });
});

describe.each([
  ['stopProject', {}],
  ['cancelProject', { cancelled: true }],
] as const)('В5: %s внешней', (uc, mark) => {
  it('открытые внутри на любой глубине — тем же исходом; весть одна', async () => {
    stand.owners = { [POLIS]: 'u7-dev' };
    stand.seedGoals();
    seedDeep();
    const yes = { words: 'Да', basis: 'own' } as const;
    stand.givenGoal(GOALS.next, (g) => g.startGoal(OLEG, T0));
    stand.givenGoal(GOALS.next, (g) => g.submitGoal(sent, OLEG, T0));
    stand.givenGoal(GOALS.next, (g) => g.acceptGoal(yes, {}, VERA, T0));
    const accepted = rowOf(GOALS.next);
    const happened = { day: '2027-01-15', imported: true };

    const input = { projectId: OUTER, reason, happened };
    expectOk(await send(uc, input, as(MARAT), 'u7-dev'));

    const how = { at: T1, by: MARAT, happened, ...mark };
    const closed = { ...how, reason: { text: reason, at: T1 } };
    for (const id of [OUTER, GOALS.started, GOALS.submitted, DEEP]) {
      const { state, closed: now, lastRecord } = rowOf(id);
      expect(state).toBe('stopped');
      expect(now).toEqual({ ...closed, record: lastRecord } as never);
    }
    expect(rowOf(GOALS.started).nested?.step).toBe('started');
    expect(rowOf(GOALS.submitted).nested?.step).toBe('submitted');
    expect(rowOf(GOALS.next)).toEqual(accepted);
    const [first, ...inner] = stand.recorded();
    expect(first).toMatchObject({ kind: 'stopped', reason });
    expect(first).toHaveProperty('stoppedWith', undefined);
    expect(inner).toHaveLength(3);
    for (const record of inner) {
      expect(record).toMatchObject({ kind: 'stopped', stoppedWith: OUTER });
    }
    // Прошлое переносят — вести нет ни об одной.
    expect(stand.told()).toEqual([]);
  });

  it('весть — одна, о внешней', async () => {
    stand.owners = { [POLIS]: 'u7-dev' };
    stand.seedGoals();
    const input = { projectId: OUTER, reason };
    expectOk(await send(uc, input, as(MARAT), 'u7-dev'));
    expect(stand.told()).toMatchObject([{ kind: 'closed', projectId: OUTER }]);
  });

  it('открытая задача у внука — отказ, не остановлено ничего', async () => {
    stand.seedGoals();
    seedDeep();
    seedTask(DEEP);
    const res = await act(uc, { reason });
    const { payload } = expectErr(res, 'PROJECT_INSIDE_OPEN');
    expect(payload).toMatchObject({
      projects: [],
      tasks: [{ text: 'Позвонить' }],
    });
    expect(states()).toEqual(['open', 'open', 'open', 'open', 'open']);
    stand.expectNothingWritten();
  });

  it('вложенную — тоже, с тем, что в ней; соседние и внешняя идут', async () => {
    stand.seedGoals();
    seedDeep();
    expectOk(await act(uc, { projectId: GOALS.started, reason }));
    expect(states()).toEqual(['open', 'open', 'stopped', 'open', 'stopped']);
    expect(stand.recorded().at(-1)).toMatchObject({
      stoppedWith: GOALS.started,
    });
    expect(stand.told()).toEqual([]);
  });
});

it('всё или ничего: пачка не записалась — событий нет', async () => {
  stand.seedGoals();
  stand.repo.saveAll = async () => {
    throw new Error('диск');
  };
  expectErr(await act('stopProject', { reason }), 'SERVER_INTERNAL');
  stand.expectNothingWritten();
});

it('В6: передать цель, внутри которой заводили, — PROJECT_HAS_GOALS', async () => {
  stand.seedGoals();
  const both = { polisId: TEAM, reason };
  stand.team(VERA, 'project', POLIS, { organizers: [LEADER, MARAT, VERA] });
  const give = (projectId = OUTER) =>
    act('transferProject', { ...both, projectId });
  expect(expectErr(await give(), 'PROJECT_HAS_GOALS').payload).toEqual({
    goals: 3,
  });
  settle();
  expectErr(await give(), 'PROJECT_HAS_GOALS');
  const nested = expectErr(await give(GOALS.next), 'PROJECT_INSIDE_GOAL');
  expect(nested.payload).toEqual({ goalId: OUTER });
  // Уже там — «не изменилось», как и без вложенных.
  const same = await act('transferProject', { ...both, polisId: POLIS });
  expectErr(same, 'PROJECT_NOTHING_CHANGED');
  stand.expectNothingWritten();
});

it('PROJECT_HAS_GOALS раньше «не член» и «имя занято»: вводить человека в тот полис незачем', async () => {
  stand.seedGoals();
  // Веры, руководителя внешней, в новом полисе нет.
  stand.team(MARAT, 'project', POLIS, { organizers: [LEADER, MARAT] });
  const give = () => act('transferProject', { polisId: TEAM, reason });
  expectErr(await give(), 'PROJECT_HAS_GOALS');
  stand.expectNothingWritten();
});

describe('действия только верхней — PROJECT_INSIDE_GOAL', () => {
  const stage = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };
  it.each([
    ['addStage', stage],
    ['moveProject', { current: true }],
    ['giveOwnPolis', { ownPolisId: TEAM, reason }],
    ['changeProject', { customer: 'Клиника' }],
    ['completeProject', { words: 'Готово' }],
  ] as const)('%s', async (uc, input) => {
    stand.seedGoals();
    // Вера ведёт внешнюю: ей и принимать.
    const by = uc === 'completeProject' ? VERA : MARAT;
    const res = await act(uc, { projectId: GOALS.started, ...input }, by);
    const { payload } = expectErr(res, 'PROJECT_INSIDE_GOAL');
    expect(payload).toEqual({ goalId: OUTER });
    stand.expectNothingWritten();
  });
});

describe('В17: свой полис цели с вложенными', () => {
  it('открытая внутри — PROJECT_INSIDE_OPEN; закрытые — можно, и стадию затем тоже', async () => {
    stand.team(MARAT, 'project', POLIS, { organizers: [MARAT] });
    stand.seedGoals();
    const give = () => act('giveOwnPolis', { ownPolisId: TEAM, reason });
    expectErr(await give(), 'PROJECT_INSIDE_OPEN');
    stand.expectNothingWritten();
    settle();
    expectOk(await give());
    const stage = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };
    expectOk(await act('addStage', stage));
  });
});

describe('changeProject вложенной', () => {
  it('«как проверить» впервые: записано, было — null; сдана — сначала вернуть', async () => {
    stand.seedGoals();
    const change = (projectId: string) =>
      act('changeProject', { projectId, check: 'Глазами' }, OLEG);
    expectOk(await change(GOALS.started));
    expect(rowOf(GOALS.started).nested?.check).toBe('Глазами');
    expect(stand.recorded()).toMatchObject([
      { kind: 'changed', check: 'Глазами', was: { check: null } },
    ]);
    const res = await change(GOALS.submitted);
    const { payload } = expectErr(res, 'PROJECT_GOAL_WRONG_STATE');
    expect(payload).toEqual({ step: 'submitted' });
    expectErr(await act('changeProject', { check: 'Г' }), 'PROJECT_NOT_NESTED');
  });
});

describe('В16: приложение-хозяин без человека', () => {
  beforeEach(() => {
    stand.owners = { [POLIS]: APP };
    stand.seedGoals();
  });

  it('выполняет из next и из submitted — «сделана», автор — оно', async () => {
    for (const id of [GOALS.next, GOALS.submitted]) {
      expectOk(await alone('completeProject', id, { words: 'Сдан' }));
      expect(stand.repo.restoredOrThrow(id).step).toBe('done');
      expect(rowOf(id).closed).toMatchObject({ app: APP });
    }
    expectOk(await alone('stopProject', GOALS.started, { reason }));
    expect(stand.recorded()).toMatchObject([
      { kind: 'completed', app: APP },
      { kind: 'completed', app: APP },
      { kind: 'stopped', app: APP },
    ]);
    const closed = { kind: 'nestedClosed', app: APP, goalId: OUTER };
    expect(stand.told()).toMatchObject([
      { ...closed, projectId: GOALS.next, outcome: 'completed' },
      { ...closed, projectId: GOALS.submitted, outcome: 'completed' },
      { ...closed, projectId: GOALS.started, outcome: 'stopped' },
    ]);
  });

  it('начинает: в записи — оно, вести нет; дальше сдаёт и принимает человек', async () => {
    expectOk(await alone('startGoal', GOALS.next));
    expect(stand.repo.restoredOrThrow(GOALS.next).step).toBe('started');
    const [record, ...rest] = stand.recorded();
    expect(rest).toEqual([]);
    expect(record).toMatchObject({ kind: 'goalStarted', app: APP });
    expect(record).not.toMatchObject({ by: expect.anything() });
    expect(record).not.toMatchObject({ happened: expect.anything() });
    expect(stand.told()).toEqual([]);

    const { payload } = expectErr(
      await alone('startGoal', GOALS.next),
      'PROJECT_GOAL_WRONG_STATE',
    );
    expect(payload).toEqual({ step: 'started' });
    expectErr(await alone('startGoal', OUTER), 'PROJECT_NOT_NESTED');
    const projectId = GOALS.next;
    expectOk(await send('submitGoal', { projectId, ...sent }, as(OLEG), APP));
    const said = { projectId, words: 'Да', basis: 'own' };
    expectOk(await send('acceptGoal', said, as(VERA), APP));
  });

  it('начинает только хозяин: полис без хозяина — ACCESS_DENIED', async () => {
    stand.owners = {};
    expectErr(await alone('startGoal', GOALS.next), 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('сдать, принять, вернуть, отменить — ACCESS_DENIED; чужому — всё', async () => {
    const said = { words: 'Да', basis: 'own' };
    const steps = [
      ['submitGoal', GOALS.started, sent],
      ['acceptGoal', GOALS.submitted, said],
      ['returnGoal', GOALS.submitted, said],
      ['cancelProject', GOALS.next, { reason }],
    ] as const;
    for (const [uc, id, input] of steps) {
      expectErr(await alone(uc, id, input), 'ACCESS_DENIED');
    }
    const more = [
      ['startGoal', GOALS.next, {}],
      ['completeProject', GOALS.next, { words: 'Да' }],
      ['stopProject', GOALS.next, { reason }],
    ] as const;
    for (const [uc, id, input] of [...steps, ...more]) {
      expectErr(await alone(uc, id, input, 'u7-dev'), 'ACCESS_DENIED');
    }
    stand.expectNothingWritten();
  });

  it('слова — по тому же правилу: внутри пусто — нужны', async () => {
    const res = await alone('completeProject', GOALS.next);
    expectErr(res, 'PROJECT_STAGES_NOT_ACCEPTED');
    stand.expectNothingWritten();
  });

  it('В20: повтор — PROJECT_CLOSED с исходом, и другим действием тоже', async () => {
    const words = { words: 'Сдан' };
    expectOk(await alone('completeProject', GOALS.next, words));
    for (const [uc, input] of [
      ['completeProject', words],
      ['stopProject', { reason }],
    ] as const) {
      const res = await alone(uc, GOALS.next, input);
      const { payload } = expectErr(res, 'PROJECT_CLOSED');
      expect(payload).toEqual({ state: 'completed' });
    }
    // Право проверяют раньше исхода; у кого оно есть, слышит исход.
    const by = (one: string) =>
      send('completeProject', { projectId: GOALS.next }, as(one), APP);
    expectErr(await by(VERA), 'PROJECT_CLOSED');
    expectErr(await by(OLEG), 'ACCESS_DENIED');
  });
});

describe('В13: задача в сданную', () => {
  const text = 'Позвонить';
  it('createTask и moveTask — PROJECT_GOAL_WRONG_STATE; вернули — можно', async () => {
    stand.seedGoals();
    seedTask();
    stand.participants({});
    const goalId = GOALS.submitted;
    const create = () =>
      send(
        'createTask',
        { polisId: POLIS, text, assigneeId: MARAT, goalId },
        as(MARAT),
      );
    const move = () =>
      send('moveTask', { taskId: testUuid('task'), goalId }, as(MARAT));
    expectErr(await create(), 'PROJECT_GOAL_WRONG_STATE');
    expectErr(await move(), 'PROJECT_GOAL_WRONG_STATE');
    expect(stand.tasks.saved).toEqual([]);
    const back = { words: 'Нет цен', basis: 'own' } as const;
    stand.givenGoal(goalId, (g) => g.returnGoal(back, {}, VERA, T0));
    expectOk(await create());
    expectOk(await move());
  });
});

describe('В28: открытая вложенная в закрытой внешней', () => {
  it('проект со своим полисом не закрыть; саму её ведут и закрывают', async () => {
    stand.team(MARAT, 'project', POLIS, { organizers: [MARAT] });
    stand.seed('accepted', { ownPolisId: TEAM });
    const at = { polisId: TEAM, managerId: OLEG };
    const outer = testUuid('shut-outer');
    const [left, right] = [testUuid('left'), testUuid('right')];
    stand.seedOther({ ...at, uuid: outer, name: 'Была' }, (g) =>
      g.stop('так', LEADER, T0),
    );
    const goal = { projectId: outer, name: 'Была' };
    stand.seedOther({
      ...at,
      uuid: left,
      name: 'Л',
      inside: { goal, order: 1 },
    });
    stand.seedOther({
      ...at,
      uuid: right,
      name: 'П',
      inside: { goal, order: 2 },
    });
    const close = () => act('completeProject', { projectId: PROJECT });
    const { payload } = expectErr(await close(), 'PROJECT_INSIDE_OPEN');
    expect(payload).toMatchObject({
      projects: [
        { projectId: left, name: 'Л' },
        { projectId: right, name: 'П' },
      ],
    });
    stand.expectNothingWritten();

    expectOk(await act('startGoal', { projectId: left }));
    expectOk(await act('submitGoal', { projectId: left, ...sent }));
    const said = { projectId: left, words: 'Да', basis: 'own' };
    stand.givenGoal(left, (g) =>
      g.assignManager({ managerId: MARAT, reason }, LEADER, T0),
    );
    // Руководитель закрытой внешней принимает, как и открытой.
    expectOk(await act('acceptGoal', said, OLEG));
    expectOk(await act('stopProject', { projectId: right, reason }));
    expectOk(await close());
  });
});
