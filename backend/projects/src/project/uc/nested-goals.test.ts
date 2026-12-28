import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef } from '@polis/domain/polis/contract';
import { TaskAr } from '@polis/domain/projects';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { createProjectsModule } from '../../projects.module';
import {
  ALIEN,
  as,
  fromApp,
  GOALS,
  GULNARA,
  LEADER,
  MARAT,
  OLEG,
  OUTER,
  POLIS,
  PROJECT,
  ProjectUcStand,
  polisAnswer,
  T0,
  T1,
  TEAM,
  VERA,
} from './project-uc.fixture';

// Вложенные цели: Вера ведёт внешнюю, Олег — то, что в ней; организаторы —
// Нурболат и Марат. Ходы и правила по отдельности — в тестах домена.

let stand: ProjectUcStand;
beforeEach(() => {
  stand = new ProjectUcStand();
});

const act = (uc: string, input: object, by: string, app?: string) =>
  createProjectsModule(stand.deps).dispatch(
    { uc, input } as never,
    as(by),
    fromApp(app),
  );

const NEW = testUuid('new-goal');
const CART = { goalId: OUTER, projectId: NEW, name: 'Корзина', result: 'Есть' };
const add = (input: object = {}, by = VERA, app?: string) =>
  act('addGoal', { ...CART, ...input }, by, app);
const sent = { ready: 'Макет', where: 'figma' };
const submit = (projectId = GOALS.started, by = OLEG) =>
  act('submitGoal', { projectId, ...sent }, by);
const accept = (by: string, input: object = {}) => {
  const said = { projectId: GOALS.submitted, words: 'Да', basis: 'own' };
  return act('acceptGoal', { ...said, ...input }, by);
};
const giveBack = (by: string, input: object = {}) => {
  const said = { projectId: GOALS.submitted, words: 'Нет цен' };
  return act('returnGoal', { ...said, ...input }, by);
};
const nestedOf = (projectId: string) =>
  stand.repo.restoredOrThrow(projectId).snapshot().nested;
/** Задача Марата прямо в названной цели. */
const seedTask = (goalId: string) => {
  const task = TaskAr.create(
    {
      ...{ uuid: testUuid('task'), polisId: POLIS, goalId },
      ...{ text: 'Позвонить', assigneeId: MARAT },
    },
    LEADER,
    T0,
  );
  stand.tasks.seed(expectOk(task).snapshot());
};

describe('addGoal', () => {
  it('руководитель внешней завёл: ведёт он сам, последней, запись называет внешнюю', async () => {
    stand.seedGoals();
    expect(expectOk(await add())).toEqual({ projectId: NEW });

    const goal = stand.repo.restoredOrThrow(NEW).snapshot();
    expect(goal).toMatchObject({
      ...{ polisId: POLIS, managerId: VERA, state: 'open' },
      nested: { goalId: OUTER, order: 4, step: 'next' },
    });
    expect(stand.recorded()).toMatchObject([
      {
        ...{ kind: 'created', no: 1, by: VERA, at: T1 },
        goal: { projectId: OUTER, name: 'Портал' },
      },
    ]);
    // Внешнюю не тронули: ни записи, ни строки.
    expect(stand.repo.saved).toHaveLength(1);
    expect(stand.told()).toEqual([]);
  });

  it('названы руководитель, срок, как проверить и соседняя; id даёт сервер', async () => {
    stand.seedGoals();
    const extra = { managerId: MARAT, due: '2027-06-01', check: 'Купить' };
    const before = GOALS.started;
    const input = { ...extra, before, projectId: undefined };
    const { projectId } = expectOk(await add(input)) as { projectId: string };
    const goal = stand.repo.restoredOrThrow(projectId).snapshot();
    expect(goal).toMatchObject({ managerId: MARAT, due: '2027-06-01' });
    expect(goal.nested).toMatchObject({ order: 1.5, check: 'Купить' });
    expect(stand.recorded()).toMatchObject([
      { check: 'Купить', before: { projectId: before, name: 'Каталог' } },
    ]);
  });

  it('глубже — тоже; ведут руководители всех внешних и организатор, прочим — отказ', async () => {
    stand.members(LEADER, VERA, OLEG, MARAT, ALIEN);
    stand.seedGoals();
    const goalId = GOALS.next;
    expectErr(await add({ goalId }, ALIEN), 'ACCESS_DENIED');
    expectErr(await add({}, OLEG), 'ACCESS_DENIED');
    stand.expectNothingWritten();
    for (const [name, by] of [
      ['А', VERA],
      ['Б', OLEG],
      ['В', MARAT],
    ] as const) {
      const input = { goalId, projectId: undefined, name };
      expectOk(await add(input, by));
    }
  });

  it('В12: повтор — PROJECT_ID_TAKEN: имя прежнее, другое; внешнюю сдали, закрыли', async () => {
    stand.seedGoals();
    const inside = { goalId: GOALS.started };
    expectOk(await add(inside));
    const again = async () => {
      for (const name of [CART.name, 'Другое']) {
        const res = await add({ ...inside, name });
        const { payload } = expectErr(res, 'PROJECT_ID_TAKEN');
        expect(payload).toEqual({ projectId: NEW });
      }
    };
    await again();
    stand.givenGoal(GOALS.started, (goal) => goal.submitGoal(sent, OLEG, T1));
    await again();
    stand.givenGoal(GOALS.started, (goal) => goal.stop('так', LEADER, T1));
    await again();
    expect(stand.repo.saved).toHaveLength(1);
  });

  it('id занят и чужой историей', async () => {
    stand.seedGoals();
    await stand.recordOf(NEW);
    expectErr(await add(), 'PROJECT_ID_TAKEN');
  });

  it('внешняя сдана, закрыта, со стадиями, со своим полисом, её нет — свой отказ', async () => {
    stand.seedGoals();
    stand.seed();
    const into = (goalId: string) => add({ goalId });
    const submitted = await into(GOALS.submitted);
    const { payload } = expectErr(submitted, 'PROJECT_GOAL_WRONG_STATE');
    expect(payload).toEqual({ step: 'submitted' });
    const busy = expectErr(await into(PROJECT), 'PROJECT_PLAN_BUSY');
    expect(busy.payload).toEqual({ stages: 1, goals: 0 });
    // Закрытие хода не трогает: сданная и закрытая — закрытая.
    stand.givenGoal(GOALS.submitted, (goal) => goal.stop('так', LEADER, T1));
    expectErr(await into(GOALS.submitted), 'PROJECT_CLOSED');
    const missing = testUuid('missing');
    const none = expectErr(await into(missing), 'PROJECT_NOT_FOUND');
    expect(none.payload).toEqual({ projectId: missing });

    stand.team();
    stand.seedOther({ ownPolisId: TEAM });
    const own = testUuid('other-project');
    const res = await add({ goalId: own }, LEADER);
    expectErr(res, 'PROJECT_HAS_OWN_POLIS');
    stand.expectNothingWritten();
  });

  it('соседней нет среди вложенных, руководитель посторонний, полис закрыт — отказ', async () => {
    stand.seedGoals();
    const before = expectErr(await add({ before: OUTER }), 'PROJECT_NOT_FOUND');
    expect(before.payload).toEqual({ projectId: OUTER });
    const alien = await add({ managerId: ALIEN });
    expectErr(alien, 'PROJECT_MANAGER_NOT_MEMBER');
    stand.polis.answer(GetPolisUcDef, () => {
      const closed = { at: T0, by: LEADER, words: 'Всё', outcome: 'stopped' };
      const polis = { polisId: POLIS, name: 'u7-dev' };
      const { value } = polisAnswer(polis, [LEADER, VERA], [LEADER]);
      return { ok: true, value: { ...value, closed } } as never;
    });
    expectErr(await add(), 'POLIS_CLOSED');
    stand.expectNothingWritten();
  });

  it('В7: имя верхней и цели из другой внешней — можно; соседней — нет, и закрытой', async () => {
    stand.seedGoals();
    const free = (input: object) => add({ projectId: undefined, ...input });
    expectOk(await free({ name: 'Портал' }));
    expectOk(await free({ goalId: GOALS.next, name: 'Каталог' }));
    stand.givenGoal(GOALS.next, (goal) => goal.stop('так', LEADER, T1));
    for (const name of ['каталог', 'Меню']) {
      expectErr(await free({ name }), 'PROJECT_NAME_TAKEN');
    }
    // И верхней имя вложенной не мешает, и при правке — только соседние.
    const top = { polisId: POLIS, result: 'Есть', managerId: VERA };
    const created = { ...top, name: 'Каталог' };
    expectOk(await act('createProject', created, LEADER));
    const rename = (name: string) =>
      act('changeProject', { projectId: GOALS.started, name }, LEADER);
    expectErr(await rename('Поиск'), 'PROJECT_NAME_TAKEN');
    expectOk(await rename('Общее'));
  });

  it('В30: дважды перед одной и той же — порядок верный', async () => {
    stand.seedGoals();
    for (const name of ['А', 'Б']) {
      const input = { projectId: testUuid(name), name, before: GOALS.started };
      expectOk(await add(input));
    }
    const at = [GOALS.next, testUuid('А'), testUuid('Б'), GOALS.started];
    const orders = at.map((id) => nestedOf(id)?.order ?? 0);
    expect(orders).toEqual([1, 1.5, 1.75, 2]);
  });
});

describe('ход вложенной', () => {
  it('начали, сдали: внешняя сама не ходит, вестей нет', async () => {
    stand.seedGoals();
    const { next } = GOALS;
    expectOk(await act('startGoal', { projectId: next }, OLEG));
    expectOk(await submit(next, VERA));
    expect(nestedOf(next)).toMatchObject({
      ...{ step: 'submitted', submission: { by: VERA, at: T1 } },
    });
    const kinds = stand.recorded().map(({ kind }) => kind);
    expect(kinds).toEqual(['goalStarted', 'goalSubmitted']);
    expect(stand.told()).toEqual([]);
  });

  it('В12: второй submitGoal — PROJECT_GOAL_WRONG_STATE', async () => {
    stand.seedGoals();
    expectOk(await submit());
    const { payload } = expectErr(await submit(), 'PROJECT_GOAL_WRONG_STATE');
    expect(payload).toEqual({ step: 'submitted' });
  });

  it('внутри открыта цель или задача — PROJECT_INSIDE_OPEN; у соседней — не держит', async () => {
    stand.seedGoals();
    seedTask(GOALS.next);
    expectOk(await add({ goalId: GOALS.started }));
    const cart = { projectId: NEW, name: 'Корзина' };
    const goal = expectErr(await submit(), 'PROJECT_INSIDE_OPEN');
    expect(goal.payload).toMatchObject({ projects: [cart], tasks: [] });
    stand.givenGoal(NEW, (one) => one.stop('так', LEADER, T1));
    seedTask(GOALS.started);
    const task = expectErr(await submit(), 'PROJECT_INSIDE_OPEN');
    expect(task.payload).toMatchObject({
      ...{ projects: [], tasks: [{ taskId: testUuid('task') }] },
    });
    seedTask(GOALS.next);
    expectOk(await submit());
  });

  it('задача попала в сданную — не принять, а вернуть можно', async () => {
    stand.seedGoals();
    seedTask(GOALS.submitted);
    expectErr(await accept(VERA), 'PROJECT_INSIDE_OPEN');
    stand.expectNothingWritten();
    expectOk(await giveBack(VERA));
  });

  it('верхняя — PROJECT_NOT_NESTED на всех четырёх', async () => {
    stand.seedGoals({ acceptorId: MARAT });
    stand.participants({});
    const projectId = OUTER;
    for (const res of [
      await act('startGoal', { projectId }, MARAT),
      await submit(projectId, MARAT),
      await accept(MARAT, { projectId }),
      await giveBack(MARAT, { projectId }),
    ]) {
      expectErr(res, 'PROJECT_NOT_NESTED');
    }
    stand.expectNothingWritten();
  });
});

describe('кто принимает вложенную', () => {
  it('никто не назван — руководитель внешней, и со слов заказчика верхней', async () => {
    stand.seedGoals({ customer: 'Клиника' });
    for (const by of [LEADER, MARAT, OLEG]) {
      const { payload } = expectErr(await accept(by), 'ACCESS_DENIED');
      expect(payload).toMatchObject({ rule: 'isAcceptor' });
      expectErr(await giveBack(by), 'ACCESS_DENIED');
    }
    stand.expectNothingWritten();
    const said = { basis: 'customer', saidBy: 'Анна' };
    expectOk(await giveBack(VERA, said));
    expectOk(await submit(GOALS.submitted));
    expectOk(await accept(VERA, said));
    const acceptance = { ...said, customer: 'Клиника' };
    expect(nestedOf(GOALS.submitted)).toMatchObject({
      ...{ returned: { times: 1, by: VERA }, acceptance },
    });
    expect(stand.recorded().at(-1)).toMatchObject({
      ...{ kind: 'completed', by: VERA, words: 'Да', acceptance },
    });
    expect(stand.told()).toEqual([]);
  });

  it('назван у внешней, участница, — только она и только от себя', async () => {
    stand.participants({ [POLIS]: [GULNARA] });
    stand.seedGoals({ customer: 'Клиника', acceptorId: GULNARA });
    for (const by of [LEADER, VERA, OLEG]) {
      expectErr(await accept(by), 'ACCESS_DENIED');
    }
    const other = await accept(GULNARA, { basis: 'customer' });
    expectErr(other, 'PROJECT_ACCEPTOR_DECIDES');
    expectOk(await accept(GULNARA));
    expect(nestedOf(GOALS.submitted)?.acceptance).toEqual({
      ...{ basis: 'own', byAcceptor: true },
    });
  });

  it('свой важнее принимающего внешней', async () => {
    stand.participants({ [POLIS]: [GULNARA] });
    stand.seedGoals({ acceptorId: GULNARA });
    const own = { acceptorId: MARAT, reason: 'так' };
    stand.givenGoal(GOALS.submitted, (goal) =>
      goal.assignAcceptor(own, LEADER, T0),
    );
    expectErr(await accept(GULNARA), 'ACCESS_DENIED');
    expectOk(await accept(MARAT));
  });

  it('ушёл названный или руководитель внешней — никто, пока не назовут другого', async () => {
    stand.participants({});
    stand.seedGoals({ acceptorId: GULNARA });
    const denied = async (by: string) => {
      const { payload } = expectErr(await accept(by), 'ACCESS_DENIED');
      expect(payload).toMatchObject({ rule: 'acceptorHere' });
    };
    for (const by of [GULNARA, LEADER, VERA]) await denied(by);
    stand.seedGoals();
    stand.members(LEADER, OLEG, MARAT);
    for (const by of [VERA, LEADER]) await denied(by);
    stand.expectNothingWritten();
    const said = { projectId: GOALS.submitted, reason: 'так' };
    const named = { ...said, acceptorId: LEADER };
    expectOk(await act('assignAcceptor', named, LEADER));
    expectOk(await accept(LEADER));
  });

  it('заказчика у верхней нет — со слов заказчика не принять', async () => {
    stand.seedGoals();
    const res = await accept(VERA, { basis: 'customer' });
    expectErr(res, 'PROJECT_CUSTOMER_ABSENT');
    stand.expectNothingWritten();
  });

  it('«чьи слова» без заказчика в основании — отказ ввода', async () => {
    stand.seedGoals();
    for (const res of [
      await accept(VERA, { saidBy: 'Анна' }),
      await giveBack(VERA, { saidBy: 'Анна' }),
    ]) {
      expectErr(res, 'INPUT_VALIDATION');
    }
  });
});

describe('В27: день события', () => {
  const happened = { day: '2026-12-01', imported: true };

  it('в полисе без хозяина — POLIS_OWNER_APP_ABSENT', async () => {
    stand.seedGoals();
    expectErr(await add({ happened }), 'POLIS_OWNER_APP_ABSENT');
    stand.expectNothingWritten();
  });

  it('хозяин назван — день записан; чужому приложению — отказ', async () => {
    stand.owners = { [POLIS]: 'open-school' };
    stand.seedGoals();
    const other = await add({ happened }, VERA, 'u7-dev');
    expectErr(other, 'POLIS_OWNER_APP_OTHER');
    stand.expectNothingWritten();
    expectOk(await add({ happened }, VERA, 'open-school'));
    expect(stand.recorded()).toMatchObject([{ kind: 'created', happened }]);
  });
});
