import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import { GoalTree } from './goal-tree';
import { goalOf, submit, threeLevels } from './goal-tree.fixture';
import { ProjectAr } from './project.ar';
import { LEADER, OLEG, T1, T2, TEAM, VERA } from './project.ar.fixture';

const MARAT = testUuid('marat');
const names = (goals: readonly { readonly name: string }[]) =>
  goals.map(({ name }) => name);
const name = (goal: ProjectAr, acceptorId: string | null) =>
  expectOk(goal.assignAcceptor({ acceptorId, reason: 'так' }, LEADER, T1));

describe('GoalTree: что берут у внешних', () => {
  /** Верхнюю ведёт Вера, часть — Олег, часть части — Марат. */
  const three = () => {
    const top = goalOf('Сайт', undefined, { managerId: VERA });
    const middle = goalOf('Каталог', top, { managerId: OLEG });
    const deep = goalOf('Поиск', middle, { managerId: MARAT });
    return { top, middle, deep, tree: new GoalTree([top, middle, deep]) };
  };

  it('ведёт руководитель самой цели и любой над ней, но не под ней', () => {
    const { top, middle, deep, tree } = three();
    const leads = (goal: ProjectAr) =>
      [VERA, OLEG, MARAT].filter((id) => tree.isManagedBy(goal, id));
    expect(leads(deep)).toEqual([VERA, OLEG, MARAT]);
    expect(leads(middle)).toEqual([VERA, OLEG]);
    expect(leads(top)).toEqual([VERA]);
  });

  it('принимает свой, нет — принимающий прямой внешней, нет — её руководитель', () => {
    const { top, middle, deep, tree } = three();
    const [byRole, named] = [
      { personId: OLEG, isNamed: false },
      { personId: MARAT, isNamed: true },
    ];
    expect(tree.acceptorOf(deep)).toEqual(byRole);
    // Выше прямой внешней не смотрят.
    name(top, LEADER);
    expect(tree.acceptorOf(deep)).toEqual(byRole);
    name(middle, MARAT);
    expect(tree.acceptorOf(deep)).toEqual(named);
    name(deep, VERA);
    expect(tree.acceptorOf(deep)).toEqual({ personId: VERA, isNamed: true });
    name(deep, null);
    name(middle, null);
    expect(tree.acceptorOf(deep)).toEqual(byRole);
  });

  it('у верхней — только названный; у внешней руководителя нет — никто', () => {
    const { top, middle, tree } = three();
    expect(tree.acceptorOf(top)).toBeUndefined();
    const { managerId: _, ...rest } = top.snapshot();
    const own = ProjectAr.restore({ ...rest, ownPolisId: TEAM });
    expect(new GoalTree([own, middle]).acceptorOf(middle)).toBeUndefined();
  });

  it('у какой цели назван: у самой, нет — у прямой внешней; выше — не её', () => {
    const { top, middle, deep, tree } = three();
    name(top, LEADER);
    expect(tree.namedOf(deep)).toBeUndefined();
    name(middle, MARAT);
    const above = { personId: MARAT, projectId: middle.uuid };
    expect(tree.namedOf(deep)).toEqual(above);
    name(deep, VERA);
    const own = { personId: VERA, projectId: deep.uuid };
    expect(tree.namedOf(deep)).toEqual(own);
  });

  it('внешние — сверху вниз; у верхней их нет', () => {
    const { top, middle, deep, tree } = three();
    expect(names(tree.outside(deep))).toEqual(['Сайт', 'Каталог']);
    expect(names(tree.outside(middle))).toEqual(['Сайт']);
    expect(tree.outside(top)).toEqual([]);
  });

  it('заказчик — верхней цели; у неё нет — нет ни у кого', () => {
    const { top, deep, tree } = threeLevels();
    expect(tree.customerOf(deep)).toBe('Клиника');
    expect(tree.customerOf(top)).toBe('Клиника');
    const own = goalOf('Для себя');
    const part = goalOf('Часть', own);
    expect(new GoalTree([own, part]).customerOf(part)).toBeUndefined();
  });
});

describe('GoalTree: соседние', () => {
  const top = goalOf('Сайт');
  const [first, second] = [
    goalOf('Первая', top, { order: 1 }),
    goalOf('Вторая', top, { order: 2 }),
  ];
  const deep = goalOf('Глубже', first);

  it('прямые вложенные — по порядку, равные — по дню заведения', () => {
    const late = goalOf('Поздняя', top, { order: 1, at: T2 });
    const tree = new GoalTree([second, late, deep, top, first]);
    const inside = names(tree.inside(top.uuid));
    expect(inside).toEqual(['Первая', 'Поздняя', 'Вторая']);
    expect(tree.inside(deep.uuid)).toEqual([]);
  });

  it('в плане — открытые и выполненные; остановленные и внуки не в счёт', () => {
    const done = submit(goalOf('Принятая', top));
    const said = { words: 'Да', basis: 'own' } as const;
    expectOk(done.acceptGoal(said, {}, LEADER, T1));
    const stopped = goalOf('Остановленная', top);
    expectOk(stopped.stop('так', LEADER, T1));
    const tree = new GoalTree([top, first, deep, done, stopped]);
    expect(tree.count(top.uuid)).toMatchObject({ total: 2, stopped: 1 });
    expect(tree.count(second.uuid)).toBeUndefined();
  });

  describe('идёт одна — с какого мига', () => {
    const DAY = T2 - T1;
    const [T3, T4] = [T2 + DAY, T2 + 2 * DAY];
    const own = { words: 'Да', basis: 'own' } as const;
    const sent = { ready: 'Макет', where: 'figma' };
    /** Заведена в T0, начата в этот миг. */
    const started = (name: string, at = T1) => {
      const goal = goalOf(name, top);
      expectOk(goal.startGoal(VERA, at));
      return goal;
    };
    const since = (goal: ProjectAr, ...beside: ProjectAr[]) =>
      new GoalTree([top, ...beside, goal]).aloneSince(goal);

    it('рядом никто не шёл — с её начала, а не заведения; внуки и впереди стоящие не в счёт', () => {
      const menu = started('Меню');
      expect(since(menu, second)).toBe(T1);
      const inside = goalOf('Внутри', menu);
      expectOk(inside.startGoal(VERA, T2));
      expect(since(menu, inside)).toBe(T1);
      const dropped = goalOf('Не начатая', top);
      expectOk(dropped.stop('так', LEADER, T3));
      expect(since(menu, dropped)).toBe(T1);
    });

    it('рядом идёт другая, не идёт сама или верхняя — нет', () => {
      const menu = started('Меню');
      expect(since(menu, started('Цены', T2))).toBeUndefined();
      expect(since(second)).toBeUndefined();
      expect(since(submit(goalOf('Сданная', top)))).toBeUndefined();
      const stopped = started('Остановленная');
      expectOk(stopped.stop('так', LEADER, T2));
      expect(since(stopped)).toBeUndefined();
      expect(since(top)).toBeUndefined();
    });

    it('шедшую рядом сдали — с мига сдачи, хоть приняли и позже', () => {
      const prices = started('Цены');
      expectOk(prices.submitGoal(sent, VERA, T3));
      expect(since(started('Меню'), prices)).toBe(T3);
      expectOk(prices.acceptGoal(own, {}, LEADER, T4));
      expect(since(started('Меню'), prices)).toBe(T3);
      // Сдали раньше, чем начали эту, — с её начала.
      expect(since(started('Меню', T4), prices)).toBe(T4);
    });

    it('шедшую рядом остановили — с мига остановки', () => {
      const prices = started('Цены');
      expectOk(prices.stop('так', LEADER, T3));
      expect(since(started('Меню'), prices)).toBe(T3);
    });

    it('приложение ведёт цели по очереди — с закрытия прошлой', () => {
      const app = { app: 'open-school' };
      const [past, now] = ['Урок 1', 'Урок 2'].map((name) => goalOf(name, top));
      if (!past || !now) throw new Error('образец не создан');
      expectOk(past.startGoal(app, T1));
      expectOk(past.complete(app, T3, 'Сдан'));
      expectOk(now.startGoal(app, T3));
      expect(since(now, past)).toBe(T3);
    });

    it('вернули — снова идёт: сама с прежнего начала, а рядом с ней другая не одна', () => {
      const back = started('Возвращённая');
      expectOk(back.submitGoal(sent, VERA, T2));
      expectOk(back.returnGoal(own, {}, LEADER, T3));
      expect(since(back)).toBe(T1);
      expect(since(started('Меню'), back)).toBeUndefined();
      expectOk(back.submitGoal(sent, VERA, T4));
      expect(since(started('Меню'), back)).toBe(T4);
    });
  });

  it('всё внутри на любой глубине: внешняя раньше вложенной, и закрытые', () => {
    const tree = new GoalTree([deep, second, first, top]);
    expect(names(tree.below(top.uuid)).toSorted()).toEqual(
      names([first, second, deep]).toSorted(),
    );
    expect(tree.below(deep.uuid)).toEqual([]);
  });

  it('счёт прямых: принятая, сделанная, сданная, в работе; остановленные — отдельно', () => {
    const app = { app: 'open-school' };
    const yes = { words: 'Да', basis: 'own' } as const;
    const accepted = submit(goalOf('Принятая', top));
    expectOk(accepted.acceptGoal(yes, {}, LEADER, T1));
    const done = goalOf('Сделанная', top);
    expectOk(done.complete(app, T1, 'Готово'));
    const waiting = submit(goalOf('Сданная', top));
    const going = goalOf('Идёт', top);
    expectOk(going.startGoal(VERA, T1));
    // Остановлена после сдачи: приёмки не ждёт.
    const stopped = submit(goalOf('Брошенная', top));
    expectOk(stopped.stop('так', LEADER, T1));
    const goals = [top, first, accepted, done, waiting, going, stopped];
    const tree = new GoalTree(goals);
    expect(tree.count(top.uuid)).toEqual({
      ...{ accepted: 1, done: 1, submitted: 1, started: 1 },
      ...{ total: 5, stopped: 1 },
    });
    expect(tree.count(first.uuid)).toBeUndefined();
    expect(tree.hasFinished(top.uuid)).toBe(true);
    expect(new GoalTree([top, going]).hasFinished(top.uuid)).toBe(false);
  });

  it('место: первая, последняя, перед первой, между; закрытая место держит', () => {
    expect(new GoalTree([top]).placeFor(top.uuid)).toBe(1);
    const third = goalOf('Третья', top, { order: 3 });
    expectOk(third.stop('так', LEADER, T1));
    const tree = new GoalTree([third, second, first, top]);
    expect(tree.placeFor(top.uuid)).toBe(4);
    expect(tree.placeFor(top.uuid, first.uuid)).toBe(0);
    expect(tree.placeFor(top.uuid, second.uuid)).toBe(1.5);
    expect(tree.placeFor(top.uuid, third.uuid)).toBe(2.5);
  });

  it('несколько раз перед одной и той же: новая — ближе к ней', () => {
    const goals = [top, first, second];
    for (const title of ['А', 'Б', 'В']) {
      const order = new GoalTree(goals).placeFor(top.uuid, second.uuid);
      goals.push(goalOf(title, top, { order }));
    }
    const inside = names(new GoalTree(goals).inside(top.uuid));
    expect(inside).toEqual(['Первая', 'А', 'Б', 'В', 'Вторая']);
  });
});
