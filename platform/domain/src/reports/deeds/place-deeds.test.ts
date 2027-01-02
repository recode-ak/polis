import { describe, expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import { ANN, at, BORIS, DeedsStand, on, VERA } from './deeds.fixture';

const AFTER = on(12, 6);
const started = { at: on(2), by: BORIS };

/** Каталог с вложенными «Поиск» и «Фильтры». */
const withNested = (of = new DeedsStand()) => {
  const catalog = of.goal('Каталог');
  const search = of.goal('Поиск', { goalId: catalog, started });
  const filters = of.goal('Фильтры', { goalId: catalog, started });
  return { of, catalog, search, filters };
};

describe('placeDeeds: что попадает в день', () => {
  it('цель двигали состояние, закрытая задача или запись; прочих в строках нет', () => {
    const { of, catalog, search, filters } = withNested();
    const quiet = of.goal('Корзина', { goalId: catalog, started });
    const given = { at: at(10), by: BORIS };
    const ready = of.goal('Оплата', {
      goalId: catalog,
      started,
      submitted: given,
    });
    of.done(search, 'Найти по слову', at(11));
    of.note(filters, 'Фильтр по цене готов', at(12));
    expect(of.goalsOf(catalog)).toEqual(['Оплата', 'Поиск', 'Фильтры']);
    expect([quiet, ready].map((goal) => of.has(goal))).toEqual([false, true]);
  });

  it('открытая задача, заведение и срок цель не двигают; впереди — только с записью', () => {
    const { of, catalog } = withNested();
    const fresh = of.goal('Новая', { goalId: catalog, since: at(9) });
    of.task(fresh, 'Когда-нибудь', { since: { at: at(9) } });
    of.goal('Верхняя новая', { since: at(9) });
    expect(of.all().size).toBe(0);
    of.note(fresh, 'Обсудили', at(10));
    expect(of.goalsOf(catalog)).toEqual(['Новая']);
    expect(of.of(catalog).goals?.[0]?.state.step).toBe('next');
  });

  it('движение вложенной — движение внешней, её проекта и компании', () => {
    const { of, catalog, search } = withNested();
    of.note(search, 'Ищет с опечатками', at(10));
    expect([...of.all().keys()].toSorted()).toEqual(
      [of.company, of.site, catalog, search].toSorted(),
    );
  });

  it('ничего не двигалось — итога нет ни у кого', () => {
    const { of } = withNested();
    expect(of.all().size).toBe(0);
  });

  it('перенесённое прошлое не считается: ни цель, ни задача, ни запись о ней', () => {
    const of = new DeedsStand();
    const happened = { day: '2026-05-14', imported: true } as const;
    const closed = { at: at(10), by: VERA, happened };
    const old = of.goal('Старая', { closed });
    expect(of.all().size).toBe(0);
    of.done(old, 'Давняя задача', at(10), { closed });
    expect(of.all().size).toBe(0);
  });
});

describe('placeDeeds: завели уже после конца, а записи есть', () => {
  const LATE = { since: on(19) };

  for (const kind of ['день', 'неделя']) {
    const stand = () =>
      kind === 'день' ? new DeedsStand() : new DeedsStand().week();

    it(`${kind}: цель видна с состоянием, с каким завели, и со своими помехами`, () => {
      const of = stand();
      const top = of.goal('Каталог', LATE);
      const nested = of.goal('Поиск', {
        ...{ ...LATE, goalId: top, started: { at: on(20), by: BORIS } },
        closed: { at: on(21), by: VERA },
      });
      of.note(nested, 'Стоим', at(10), { blocker: 'Стоим' });
      expect(of.of(top)).toMatchObject({
        state: { step: 'started', at: on(19), people: [BORIS] },
        goals: [{ goalId: nested, state: { step: 'next', at: on(19) } }],
        ...{ count: 1, blockers: [{ goalId: nested }] },
      });
      expect(of.of(nested)).toMatchObject({
        ...{ state: { step: 'next' }, topics: [{ text: 'Стоим' }] },
        blockers: [{ goalId: nested }],
      });
      expect(of.goalsOf(of.site)).toEqual(['Каталог']);
      expect(of.row(of.site)).toMatchObject({
        ...{ goalsTotal: 1, steps: { started: 1 }, blockersTotal: 1 },
      });
    });

    it(`${kind}: закрытая задача — тоже запись; нет ни того ни другого — нет и цели`, () => {
      const of = stand();
      const done = of.goal('Каталог', LATE);
      of.task(done, 'Завести', {
        ...{ state: 'done', closed: { at: at(10) } },
      });
      const empty = of.goal('Оплата', LATE);
      of.task(empty, 'Когда-нибудь', { since: { at: on(20) } });
      expect([of.has(done), of.has(empty)]).toEqual([true, false]);
      expect(of.row(of.site)).toMatchObject({ goalsTotal: 1 });
    });

    it(`${kind}: проект — тоже: с записью виден, без них его нет`, () => {
      const of = stand();
      const late = { since: { at: on(19) } };
      const shop = of.polis('project', 'Лавка', of.company, late);
      const fair = of.polis('project', 'Ярмарка', of.company, late);
      of.note(shop, 'Открылись', at(10), { blocker: 'Нет кассы' });
      expect(of.of(shop)).toMatchObject({
        ...{ outside: { count: 1 }, blockers: [{ polisId: shop }] },
      });
      expect(of.row(shop)).toMatchObject({ blockersTotal: 1 });
      expect([of.has(fair), of.row(fair)]).toEqual([false, undefined]);
    });

    it(`${kind}: рассказ о такой цели — строкой со словами и состоянием`, () => {
      const of = stand();
      const goal = of.goal('Отпуск', { ...LATE, in: of.company });
      of.tell(goal, 'Договорились.');
      expect(of.row(goal)).toEqual({
        ...{ polisId: of.company, goalId: goal, brief: 'Договорились.' },
        state: { step: 'started', at: on(19) },
      });
    });
  }
});

describe('placeDeeds: что попадает в неделю', () => {
  it('всякая открытая и закрытая за неделю: и без записей, и впереди', () => {
    const { of, catalog } = withNested();
    of.week().goal('Оплата', { goalId: catalog });
    of.goal('Доставка', { goalId: catalog, closed: { at: on(13), by: VERA } });
    of.goal('Прежняя', { goalId: catalog, closed: { at: on(5), by: VERA } });
    const names = ['Доставка', 'Поиск', 'Фильтры', 'Оплата'];
    expect(of.goalsOf(catalog)).toEqual(names);
    expect(of.of(catalog).goals?.map(({ count }) => count)).toEqual([
      0, 0, 0, 0,
    ]);
    expect(of.of(catalog).steps).toEqual({ accepted: 1, started: 2, next: 1 });
  });

  it('закрытая раньше: с записью — и в дне, и в неделе, последней и не в счёте', () => {
    const say = (of: DeedsStand) => {
      const old = of.goal('Прежняя', { closed: { at: on(5), by: VERA } });
      of.note(of.goal('Сейчас'), 'Пишем', at(10));
      expect(of.has(old)).toBe(false);
      of.note(old, 'Поправили опечатку', at(10));
      const state = { step: 'accepted', at: on(5), earlier: true } as const;
      expect(of.goalsOf(of.site)).toEqual(['Сейчас', 'Прежняя']);
      expect(of.of(of.site).goals?.[1]).toMatchObject({ state, count: 1 });
      expect(of.of(of.site).steps).toEqual({ started: 1 });
      expect(of.of(old).state).toEqual({ ...state, people: [VERA] });
      expect(of.of(old).topics).toHaveLength(1);
      expect(of.row(of.site)?.goals?.[1]?.state).toEqual(state);
      expect(of.of(of.company).steps).toEqual({ started: 1 });
    };
    say(new DeedsStand());
    say(new DeedsStand().week());
  });

  it('закрытая раньше прямо в компании — тоже: и с вложенными, и с рассказом', () => {
    const say = (of: DeedsStand) => {
      const inside = { in: of.company };
      const closed = { at: on(5), by: VERA };
      const due = '2027-01-02';
      const old = of.goal('Прежняя', { ...inside, closed, due });
      const told = of.goal('Урок', { ...inside, closed, due });
      of.note(old, 'Поправили опечатку', at(10));
      of.tell(told, 'Прошли урок');
      of.note(of.goal('Сейчас', inside), 'Пишем', at(10));
      const { projects, steps } = of.of(of.company);
      const names = of.names(projects?.flatMap(({ goalId }) => goalId ?? []));
      expect(names).toEqual(['Сейчас', 'Прежняя', 'Урок']);
      const state = { step: 'accepted', at: on(5), earlier: true } as const;
      expect(of.row(old)?.state).toEqual(state);
      expect(of.row(told)).toMatchObject({ state, brief: 'Прошли урок' });
      expect(steps).toEqual({ started: 1 });
      of.note(of.goal('Глава', { ...inside, goalId: old }), 'Идёт', at(11));
      expect(of.row(old)?.steps).toEqual({ next: 1 });
      expect(of.of(of.company).steps).toEqual({ started: 1, next: 1 });
    };
    say(new DeedsStand());
    say(new DeedsStand().week());
  });

  it('открытое место с итогом всегда, но без движения — тихое', () => {
    const { of, search, filters } = withNested();
    of.week().note(search, 'Ищет с опечатками', on(14));
    of.task(filters, 'Просто открыта');
    expect(of.all().get(search)?.moved).toBe(true);
    expect(of.all().get(filters)?.moved).toBe(false);
    expect(of.all().get(of.site)?.moved).toBe(true);
  });

  it('закрытая компания — итог недели только с движением', () => {
    const of = new DeedsStand().week();
    const closed = { closed: { at: on(5), by: VERA } };
    const old = of.polis('company', 'Старая', undefined, closed);
    expect(of.has(old)).toBe(false);
    of.note(old, 'Сдали архив', on(13));
    expect(of.has(old)).toBe(true);
  });

  it('просто открытая задача «Текущих» неделю не оживляет', () => {
    const of = new DeedsStand().week();
    of.task(of.site, 'Ответить гостю');
    expect(of.all().get(of.site)).toMatchObject({
      ...{ moved: false },
      deeds: { outside: { count: 0, tasks: { done: 0, open: 1 } } },
    });
    expect(of.all().get(of.company)?.moved).toBe(false);
  });

  it('закрытый раньше проект — без строки и итога, закрытый за неделю — с ними', () => {
    const of = new DeedsStand().week();
    const deal = { closed: { at: on(5), by: VERA } };
    const old = of.polis('project', 'Старый', of.company, deal);
    const now = { closed: { at: on(13), by: VERA } };
    const just = of.polis('project', 'Закрытый', of.company, now);
    expect([old, just].map((place) => of.has(place))).toEqual([false, true]);
    expect([of.row(old), of.row(just)?.goalsTotal]).toEqual([undefined, 0]);
  });
});

describe('placeDeeds: задачи цели', () => {
  it('закрытая позже — ещё открыта, заведённой позже нет, отменённая не считается', () => {
    const of = new DeedsStand();
    const goal = of.goal('Каталог');
    of.done(goal, 'Сделана давно', on(5));
    of.done(goal, 'Сделана сегодня', at(10));
    of.done(goal, 'Сделают завтра', AFTER);
    of.task(goal, 'Заведут завтра', { since: { at: AFTER } });
    const closed = { at: on(6), by: VERA };
    of.task(goal, 'Отменена', { state: 'cancelled', closed });
    const late = { at: AFTER, by: VERA };
    of.task(goal, 'Отменят завтра', { state: 'cancelled', closed: late });
    const { tasks } = of.of(goal);
    expect(tasks).toMatchObject({ doneTotal: 2, total: 4 });
    expect(tasks?.done).toEqual([
      {
        ...{ taskId: testUuid('Сделана сегодня'), text: 'Сделана сегодня' },
        ...{ state: 'done', personId: VERA, at: at(10) },
      },
    ]);
    expect(tasks?.open.map(({ text, state }) => [text, state])).toEqual([
      ['Сделают завтра', 'active'],
      ['Отменят завтра', 'active'],
    ]);
    expect(tasks?.open[0]).toMatchObject({ personId: ANN });
    expect(tasks?.open[0]).not.toHaveProperty('at');
  });

  it('задача агента: открытая — waiting и agent, у сделанной — за кого он закрыл', () => {
    const of = new DeedsStand();
    const goal = of.goal('Каталог');
    const agent = true as const;
    of.task(goal, 'Осталась', { agent, state: 'waiting' });
    of.done(goal, 'Закроет завтра', AFTER, { agent });
    of.done(goal, 'Готова', at(10), { agent });
    const { done, open } = of.of(goal).tasks ?? {};
    expect(open?.map(({ taskId, text, ...rest }) => rest)).toEqual([
      { state: 'waiting', agent },
      { state: 'waiting', agent },
    ]);
    expect(done).toMatchObject([{ state: 'done', agent, personId: VERA }]);
  });

  it('задачу ведёт приложение: open, и закрыло её оно — без человека', () => {
    const of = new DeedsStand();
    const goal = of.goal('Каталог');
    const none = { assigneeId: undefined };
    of.task(goal, 'Открыта', { ...none, state: 'open' });
    of.done(goal, 'Сделает завтра', AFTER, { ...none, closed: { at: AFTER } });
    of.done(goal, 'Сделало', at(10), { ...none, closed: { at: at(10) } });
    const { done, open } = of.of(goal).tasks ?? {};
    expect(open?.map(({ state }) => state)).toEqual(['open', 'open']);
    expect(done?.[0]).not.toHaveProperty('personId');
  });

  it('задач не было — нет и счёта; хранятся все, без предела показа', () => {
    const of = new DeedsStand();
    const [many, bare] = [of.goal('Каталог'), of.goal('Корзина')];
    for (let i = 0; i < 12; i++) {
      of.done(many, `Сделана ${i}`, at(10, i));
      of.task(many, `Открыта ${i}`);
    }
    of.note(bare, 'Обсудили', at(10));
    expect(of.of(bare)).not.toHaveProperty('tasks');
    const { done, open } = of.of(many).tasks ?? {};
    expect([done?.length, open?.length]).toEqual([12, 12]);
    expect(done?.at(-1)?.text).toBe('Сделана 11');
  });
});

describe('placeDeeds: записи и темы', () => {
  it('тема — последняя запись, число и люди; без темы — своя; закрытых задач нет', () => {
    const of = new DeedsStand();
    const goal = of.goal('Каталог');
    of.note(goal, 'Нашли ошибку', at(9), { topic: 'Поиск' });
    of.note(goal, 'Починили', at(11), { topic: 'поиск ', personId: BORIS });
    of.note(goal, 'Созвонились', at(10));
    of.done(goal, 'Кнопка', at(12));
    expect(of.of(goal).topics).toEqual([
      {
        ...{ topic: 'поиск ', text: 'Починили', at: at(11), count: 2 },
        people: [ANN, BORIS],
      },
      { text: 'Созвонились', at: at(10), count: 1, people: [ANN] },
    ]);
  });

  it('темы цели — о ней самой, у внешней вложенных нет', () => {
    const { of, catalog, search } = withNested();
    of.note(search, 'Ищет', at(10));
    of.note(catalog, 'Сверили план', at(11));
    expect(of.of(catalog).topics?.map(({ text }) => text)).toEqual([
      'Сверили план',
    ]);
  });

  it('count — все записи цели и вложенных, и закрытые задачи, каждая раз', () => {
    const { of, catalog, search } = withNested();
    of.note(search, 'Ищет', at(10));
    of.note(catalog, 'Сверили план', at(11));
    of.done(search, 'Кнопка', at(12));
    expect(of.of(of.site).goals?.[0]?.count).toBe(3);
    expect(of.of(catalog).goals?.[0]?.count).toBe(2);
  });

  it('закрытая задача ушедшей цели — раз, у цели, а не в прежнем полисе', () => {
    const closed = { at: at(10), by: VERA };
    const leave = (of: DeedsStand, place: string, goalId?: string) => {
      const said = { state: 'done', closed, polisId: of.site } as const;
      const id = of.task(place, 'Макет', {
        ...said,
        ...(goalId && { goalId }),
      });
      const record = { kind: 'task', id, blocker: 'Нет цен' } as const;
      of.note(of.site, 'Макет', at(10), record);
    };
    // Передали другому полису.
    const of = new DeedsStand();
    const shop = of.polis('project', 'Лавка', of.company);
    const goal = of.goal('Каталог', { in: shop });
    leave(of, goal);
    expect(of.has(of.site)).toBe(false);
    expect(of.of(shop).goals).toMatchObject([{ goalId: goal, count: 1 }]);
    expect(of.of(goal).blockers).toMatchObject([
      { polisId: shop, goalId: goal, text: 'Нет цен' },
    ]);
    // Стала проектом.
    const then = new DeedsStand();
    const own = then.polis('project', 'Лавка', then.company);
    leave(then, then.site, testUuid('дело Лавка'));
    expect(then.has(then.site)).toBe(false);
    expect(then.of(own).outside).toEqual({
      ...{ count: 1, tasks: { done: 1, open: 0 } },
    });
    // Ушла из компании — осталась записью прежнего полиса.
    const gone = new DeedsStand();
    leave(gone, gone.site, testUuid('Чужая'));
    expect(gone.of(gone.site).outside).toEqual({ count: 1 });
  });

  it('записи пришли не по порядку — последняя всё равно поздняя', () => {
    const of = new DeedsStand();
    const goal = of.goal('Каталог');
    const say = (text: string, hour: number) =>
      of.note(goal, text, at(hour), { topic: 'План', blocker: text });
    say('Поздняя', 12);
    say('Ранняя', 9);
    expect(of.of(goal).topics).toMatchObject([{ text: 'Поздняя', count: 2 }]);
    expect(of.of(goal).blockers).toMatchObject([{ text: 'Поздняя' }]);
  });

  it('рассказ об ушедшей цели — тема проекта: её имя и текст', () => {
    const of = new DeedsStand();
    const said = { app: 'school', personId: undefined, gone: 'Урок 3' };
    of.note(of.site, 'Прошли урок', at(10), { kind: 'report', ...said });
    const { topics, outside } = of.of(of.site);
    expect(topics).toEqual([
      { topic: 'Урок 3', text: 'Прошли урок', at: at(10), count: 1 },
    ]);
    expect(outside).toEqual({ count: 1 });
  });

  it('тексты хранятся целиком', () => {
    const of = new DeedsStand();
    const text = 'Длинное слово. '.repeat(40);
    of.note(of.site, text, at(10), { blocker: text });
    const { topics, blockers } = of.of(of.site);
    expect([topics?.[0]?.text, blockers?.[0]?.text]).toEqual([text, text]);
  });
});

describe('placeDeeds: «Текущие»', () => {
  it('проект: записи и задачи без цели; сделанная уже в count', () => {
    const of = new DeedsStand();
    const goal = of.goal('Каталог');
    of.note(of.site, 'Переезд', at(9), { topic: 'Сервер' });
    of.done(of.site, 'Продлить домен', at(10));
    of.task(of.site, 'Ответить гостю');
    of.done(goal, 'Задача цели', at(11));
    expect(of.of(of.site).outside).toEqual({
      ...{ count: 2, tasks: { done: 1, open: 1 } },
    });
    expect(of.row(of.site)?.outside).toEqual(of.of(of.site).outside);
  });

  it('сделанная в «Текущих» двигает проект, и без записей у неё итог есть', () => {
    const of = new DeedsStand();
    expect(of.has(of.site)).toBe(false);
    of.done(of.site, 'Продлить домен', at(10));
    expect(of.of(of.site)).toEqual({
      ...{ goalsTotal: 0, outside: { count: 1, tasks: { done: 1, open: 0 } } },
    });
  });

  it('закрыло приложение, записи нет — двигает и цель, и «Текущие»', () => {
    const of = new DeedsStand();
    const goal = of.goal('Каталог');
    const byApp = { state: 'done', closed: { at: at(9), app: 'ci' } } as const;
    of.task(goal, 'Сборка', byApp);
    of.task(of.site, 'Заявка', byApp);
    expect(of.all().get(goal)).toMatchObject({
      ...{ moved: true, deeds: { count: 1, tasks: { doneTotal: 1 } } },
    });
    expect(of.of(of.site).outside).toEqual({
      ...{ count: 1, tasks: { done: 1, open: 0 } },
    });
  });

  it('задачи цели, ставшей проектом, — в «Текущих» её полиса', () => {
    const of = new DeedsStand();
    const deal = testUuid('дело Сайт');
    of.task(of.company, 'Прежняя задача цели', { goalId: deal });
    of.done(of.site, 'Продлить домен', at(10));
    expect(of.of(of.site).outside?.tasks).toEqual({ done: 1, open: 1 });
    expect(of.of(of.company)).not.toHaveProperty('outside');
  });

  it('компания и подразделение — свои и подразделений внутри, без проектов', () => {
    const of = new DeedsStand();
    const help = of.polis('department', 'Поддержка', of.company);
    of.note(of.site, 'Переезд', at(9));
    of.note(of.company, 'Собрались', at(9));
    of.note(help, 'Разобрали почту', at(9));
    of.note(help, 'Ответили всем', at(10));
    const night = of.polis('department', 'Ночная смена', help);
    of.done(night, 'Дежурство', at(11));
    of.task(night, 'График');
    const tasks = { done: 1, open: 1 };
    expect(of.of(of.company).outside).toEqual({ count: 4, tasks });
    expect(of.of(help).outside).toEqual({ count: 3, tasks });
    expect(of.of(night).outside).toEqual({ count: 1, tasks });
  });

  it('работа только в подразделении двигает компанию, а строки у него нет', () => {
    const of = new DeedsStand();
    of.note(of.polis('department', 'Поддержка', of.company), 'Почта', at(9));
    expect(of.all().get(of.company)).toMatchObject({
      ...{ moved: true, deeds: { outside: { count: 1 } } },
    });
    expect(of.of(of.company)).not.toHaveProperty('projects');
  });

  it('просто открытая задача подразделения неделю компании не оживляет', () => {
    const of = new DeedsStand().week();
    of.task(of.polis('department', 'Поддержка', of.company), 'График');
    expect(of.all().get(of.company)).toMatchObject({
      ...{ moved: false },
      deeds: { outside: { count: 0, tasks: { done: 0, open: 1 } } },
    });
  });

  it('помеченное подразделение и рассказанное в «Текущие» компании не входят', () => {
    const say = (close: (of: DeedsStand, help: string) => void) => {
      const of = new DeedsStand();
      const help = of.polis('department', 'Поддержка', of.company);
      of.note(help, 'Почта', at(9));
      of.note(of.polis('department', 'Смена', help), 'Дежурство', at(9));
      of.note(of.company, 'Собрались', at(9));
      close(of, help);
      return of.of(of.company).outside;
    };
    expect(say((of, help) => of.mark(help))).toEqual({ count: 1 });
    // Рассказ о нём самом: смена внутри — отдельно.
    expect(say((of, help) => of.tell(help, 'Ок'))).toEqual({ count: 2 });
    const all = { alone: undefined };
    expect(say((of, help) => of.tell(help, 'Ок', all))).toEqual({ count: 1 });
  });

  it('у цели с вложенными — записанное на неё саму, без tasks; у цели без них нет', () => {
    const { of, catalog, search } = withNested();
    of.note(search, 'Ищет', at(10));
    of.note(catalog, 'Сверили план', at(11));
    of.done(catalog, 'Макет', at(12));
    expect(of.of(catalog).outside).toEqual({ count: 2 });
    expect(of.of(catalog).tasks).toMatchObject({ doneTotal: 1, total: 1 });
    expect(of.of(search)).not.toHaveProperty('outside');
    expect(of.of(search)).not.toHaveProperty('steps');

    const quiet = withNested();
    quiet.of.note(quiet.search, 'Ищет', at(10));
    expect(quiet.of.of(quiet.catalog)).not.toHaveProperty('outside');
  });

  it('цель из «Текущих» — обычная цель с current', () => {
    const of = new DeedsStand();
    const goal = of.goal('Мелочи', { current: true });
    const direct = { in: of.company, current: true } as const;
    const inCompany = of.goal('Отпуск', direct);
    of.note(goal, 'Сделали', at(10));
    of.note(inCompany, 'Сверили', at(10));
    expect(of.of(of.site).goals).toMatchObject([{ current: true, count: 1 }]);
    expect(of.of(of.site)).not.toHaveProperty('outside');
    expect(of.row(inCompany)).toMatchObject({ current: true, count: 1 });
  });
});

describe('placeDeeds: помехи', () => {
  const live = (place: string, of: DeedsStand) =>
    of.of(place).blockers?.map(({ text }) => text);

  it('у цели — одна на тему, поздняя; без темы — как одна тема; снятой нет', () => {
    const of = new DeedsStand();
    const goal = of.goal('Каталог');
    const say = (topic: string | undefined, blocker: string, hour: number) =>
      of.note(goal, blocker, at(hour), { topic, blocker });
    say('Поиск', 'Нет словаря', 9);
    say('поиск', 'Нет сервера', 10);
    say(undefined, 'Ждём ответа', 9);
    say(undefined, 'Ждём решения', 11);
    say('Оплата', 'Нет ключей', 9);
    of.note(goal, 'Ключи пришли', at(12), { topic: 'Оплата' });
    expect(live(goal, of)).toEqual(['Ждём решения', 'Нет сервера']);
  });

  it('помеха вложенной — одна на верхнюю и названа ею', () => {
    const { of, catalog, search, filters } = withNested();
    for (const [place, blocker, hour] of [
      [search, 'Нет словаря', 9],
      [filters, 'Нет цен', 10],
      [catalog, 'Нет макета', 8],
      [of.site, 'Нет домена', 7],
    ] as const) {
      of.note(place, blocker, at(hour), { blocker, topic: blocker });
    }
    expect(of.of(of.site).blockers).toMatchObject([
      { goalId: catalog, text: 'Нет цен', topic: 'Нет цен' },
      { text: 'Нет домена' },
    ]);
    expect(of.of(catalog).blockers).toMatchObject([
      { goalId: filters, text: 'Нет цен' },
      { goalId: search, text: 'Нет словаря' },
      { goalId: catalog, text: 'Нет макета' },
    ]);
  });

  it('у проекта и цели с вложенными свои — за последний день, когда писали', () => {
    const { of, catalog, search } = withNested(new DeedsStand().week());
    const say = (place: string, blocker: string, when: number) =>
      of.note(place, blocker, when, { blocker, topic: blocker });
    for (const place of [of.site, catalog]) {
      say(place, 'Спросили давно', on(12));
      say(place, 'Нет домена', on(14, 9));
      // До пяти утра — ещё тот же день итога.
      say(place, 'Нет почты', on(15, 3));
    }
    say(search, 'Нет словаря', on(11));
    say(search, 'Нет сервера', on(12));
    expect(live(catalog, of)).toEqual([
      'Нет почты',
      'Нет сервера',
      'Нет домена',
    ]);
    expect(live(of.site, of)).toEqual(['Нет почты', 'Нет почты', 'Нет домена']);
    expect(of.row(of.site)?.blockersTotal).toBe(3);
    // Без вложенных — последняя на каждую тему за весь промежуток.
    expect(live(search, of)).toEqual(['Нет сервера', 'Нет словаря']);

    of.note(of.site, 'Всё решили', on(16));
    expect(live(of.site, of)).toEqual(['Нет почты']);
  });

  it('последний день — по записям людей: ни приложение, ни задача его не сдвинут', () => {
    const of = new DeedsStand().week();
    of.note(of.site, 'Ждём', on(12), { blocker: 'Ждём' });
    of.note(of.site, 'Сборка прошла', on(14), { app: 'ci' });
    of.done(of.site, 'Домен', on(15));
    expect(live(of.site, of)).toEqual(['Ждём']);
  });

  it('у закрытой к концу помех нет — ни своих, ни выше; закроют после — есть', () => {
    const say = (when: number) => {
      const closed = { at: when, by: VERA };
      const { of, catalog, search } = withNested();
      const goal = of.goal('Урок', { closed });
      const shop = of.polis('project', 'Лавка', of.company, { closed });
      const outer = of.goal('Курс', { closed });
      const inner = of.goal('Глава', { goalId: outer });
      const last = of.goal('Отзывы', { goalId: catalog, closed });
      for (const place of [goal, shop, inner, last, search]) {
        of.note(place, 'Стоим', at(10), { blocker: 'Стоим' });
      }
      const count = (place: string) => of.of(place).blockers?.length ?? 0;
      return [
        ...[goal, shop, outer, inner, last, catalog, of.site].map(count),
        ...[shop, of.site].map((one) => of.row(one)?.blockersTotal ?? 0),
      ];
    };
    expect(say(at(12))).toEqual([0, 0, 0, 1, 0, 1, 1, 0, 1]);
    expect(say(AFTER)).toEqual([1, 1, 1, 1, 1, 2, 3, 1, 3]);
  });

  it('blockersTotal строки — столько же, сколько у проекта, и сверх показа', () => {
    const of = new DeedsStand();
    for (let i = 0; i < 4; i++) {
      const goal = of.goal(`Цель ${i}`);
      of.note(goal, `Мешает ${i}`, at(10), { blocker: `Мешает ${i}` });
      const own = { topic: `Тема ${i}`, blocker: `Своё ${i}` };
      of.note(of.site, `Своё ${i}`, at(11), own);
    }
    expect(of.of(of.site).blockers).toHaveLength(8);
    expect(of.row(of.site)?.blockersTotal).toBe(8);
    expect(of.of(of.company)).not.toHaveProperty('blockers');
  });

  it('день помехи — по часу итога, а не по календарю', () => {
    const of = new DeedsStand();
    const day = () => of.of(of.site).blockers?.[0]?.day;
    of.note(of.site, 'Днём', at(10), { blocker: 'Днём' });
    expect(day()).toBe('2027-01-11');
    of.note(of.site, 'Ночью', on(12, 3), { blocker: 'Ночью' });
    expect(day()).toBe('2027-01-11');
  });

  it('помеха помеченной цели в счёт не идёт', () => {
    const of = new DeedsStand();
    const [open, hidden] = [of.goal('Каталог'), of.goal('Зарплаты')];
    of.note(open, 'Ждём', at(10), { blocker: 'Ждём' });
    of.note(hidden, 'Тайна', at(11), { blocker: 'Тайна' });
    of.mark(hidden);
    expect(live(of.site, of)).toEqual(['Ждём']);
    expect(of.row(of.site)?.blockersTotal).toBe(1);
  });
});

describe('placeDeeds: у полиса два дела', () => {
  const closed = { at: on(3), by: VERA };
  const past = { closed };
  const now = { since: { at: on(4) }, due: '2027-02-01' };

  it('берём не закрытое, в каком бы порядке ни пришли', () => {
    const say = (first: object, second: object) => {
      const of = new DeedsStand().week();
      const shop = of.polis('project', 'Лавка', of.company, 'unknown');
      of.ownDeal(shop, 'Лавка', first);
      of.ownDeal(shop, 'Лавка 2', second);
      of.note(shop, 'Стоим', at(10), { blocker: 'Стоим' });
      return of.row(shop);
    };
    const row = { due: '2027-02-01', blockersTotal: 1 };
    expect(say(past, now)).toMatchObject(row);
    expect(say(now, past)).toMatchObject(row);
    const late = { since: { at: on(5) }, closed: { at: on(6), by: VERA } };
    expect(say(now, late)).toMatchObject(row);
  });

  it('закрыты оба — последнее по заведению; заведённого позже ещё нет', () => {
    const later = { since: { at: on(4) }, closed: { at: on(13), by: VERA } };
    const of = new DeedsStand().week();
    const shop = of.polis('project', 'Лавка', of.company, 'unknown');
    of.ownDeal(shop, 'Лавка 2', later);
    of.ownDeal(shop, 'Лавка', past);
    expect(of.has(shop)).toBe(true);

    const day = new DeedsStand();
    const site = day.polis('project', 'Лавка', day.company, 'unknown');
    day.ownDeal(site, 'Лавка', { closed: { at: AFTER, by: VERA } });
    day.ownDeal(site, 'Лавка 2', { since: { at: on(12, 7) } });
    day.note(site, 'Пишем', at(10));
    expect(day.has(site)).toBe(true);
  });
});

describe('placeDeeds: порядок целей', () => {
  it('приёмка, закрытые, с движением, без записей, впереди; внутри — срок и имя', () => {
    const of = new DeedsStand().week();
    const outer = of.goal('Всё');
    const inside = { goalId: outer, started };
    of.goal('Впереди', { goalId: outer });
    of.goal('Тихая', inside);
    of.goal('Живая', inside);
    of.goal('Принята', { ...inside, closed: { at: on(13), by: VERA } });
    const submitted = { at: on(5), by: BORIS };
    of.goal('Без срока', { ...inside, submitted });
    of.goal('Ёлка', { ...inside, submitted, due: '2027-02-01' });
    of.goal('Дерево', { ...inside, submitted, due: '2027-02-01' });
    of.goal('Срочная', { ...inside, submitted, due: '2027-01-20' });
    of.note(testUuid('Живая'), 'Пишем', on(14));
    expect(of.goalsOf(outer)).toEqual([
      ...['Срочная', 'Дерево', 'Ёлка', 'Без срока'],
      ...['Принята', 'Живая', 'Тихая', 'Впереди'],
    ]);
  });
});

describe('placeDeeds: компания', () => {
  it('верхняя цель — started, в проекте и в компании, и людей у компании нет', () => {
    const of = new DeedsStand();
    const goal = of.goal('Каталог');
    of.note(goal, 'Сделали', at(10));
    const state = { step: 'started', at: on(1) } as const;
    const people = [BORIS];
    expect(of.of(goal).state).toEqual({ ...state, people });
    expect(of.of(of.site).goals?.[0]?.state).toEqual({ ...state, people });
    expect(of.row(of.site)?.goals?.[0]?.state).toEqual(state);
  });

  it('цель с вложенными — строка как у проекта: она сама и её прямые вложенные', () => {
    const of = new DeedsStand();
    const outer = of.goal('Разработка', { in: of.company, due: '2027-03-01' });
    const inside = { in: of.company, goalId: outer };
    const submitted = { at: at(10), by: BORIS };
    of.goal('Вход', { ...inside, started, submitted });
    of.goal('Печать', inside);
    of.done(outer, 'Выпуск', at(11));
    const { state, goals, steps, blockers } = of.of(outer);
    expect(state?.step).toBe('started');
    expect([goals?.length, blockers]).toEqual([1, undefined]);
    expect(of.row(outer)).toEqual({
      ...{ polisId: of.company, goalId: outer, due: '2027-03-01' },
      state: { step: 'started', at: on(1) },
      tasks: { doneTotal: 1, total: 1, done: 1 },
      ...{ count: 1, goalsTotal: 2, outside: { count: 1 }, steps },
      goals: [
        {
          ...{ goalId: testUuid('Вход'), count: 0 },
          state: { step: 'submitted', at: at(10) },
        },
      ],
    });
    expect(of.of(of.company).steps).toEqual({ submitted: 1 });
  });

  it('цель прямо в компании без вложенных: целей нет, в счёт входит сама', () => {
    const of = new DeedsStand();
    const goal = of.goal('Отпуск', { in: of.company });
    of.note(goal, 'Сверили', at(10));
    expect(of.row(goal)).toEqual({
      ...{ polisId: of.company, goalId: goal, count: 1, goalsTotal: 0 },
      state: { step: 'started', at: on(1) },
    });
    expect(of.of(of.company).steps).toEqual({ started: 1 });
  });

  it('двигалась сама цель, а вложенные стояли — в счёт компании не входит', () => {
    const of = new DeedsStand();
    const outer = of.goal('Разработка', { in: of.company });
    of.goal('Вход', { in: of.company, goalId: outer, started });
    of.note(outer, 'Сверили план', at(10));
    expect(of.row(outer)).toMatchObject({ goalsTotal: 1, count: 1 });
    expect(of.of(of.company)).not.toHaveProperty('steps');
  });

  it('goalsTotal — все, что заведены прямо внутри: и закрытые, и тихие', () => {
    const { of, search } = withNested();
    of.goal('Давняя', { closed: { at: on(3), by: VERA } });
    of.goal('Завтрашняя', { since: AFTER });
    of.note(search, 'Ищет', at(10));
    expect(of.row(of.site)).toMatchObject({ goalsTotal: 2 });
    expect(of.goalsOf(of.site)).toEqual(['Каталог']);
  });

  it('steps компании — сумма строк, и непоместившихся, и подразделений', () => {
    const of = new DeedsStand().week();
    const help = of.polis('department', 'Поддержка', of.company);
    const steps = { started: 0, accepted: 0, stopped: 0 };
    for (let i = 0; i < 25; i++) {
      const above = i % 2 ? help : of.company;
      const site = of.polis('project', `Проект ${i}`, above);
      of.goal(`Открытая ${i}`, { in: site });
      const stopped = i % 5 === 0 && ({ stopped: true } as const);
      const closed = { at: on(13), by: VERA, ...stopped };
      of.goal(`Закрытая ${i}`, { in: site, closed });
      steps.started += 1;
      steps[stopped ? 'stopped' : 'accepted'] += 1;
    }
    const { projects = [], steps: said } = of.of(of.company);
    expect(projects).toHaveLength(26);
    expect(said).toEqual(steps);
    for (const step of ['started', 'accepted', 'stopped'] as const) {
      const sum = projects.reduce((n, row) => n + (row.steps?.[step] ?? 0), 0);
      expect(said?.[step]).toBe(sum);
    }
    expect(of.of(help).projects).toHaveLength(12);
  });

  it('порядок строк: с живой помехой, потом срок, потом имя', () => {
    const of = new DeedsStand().week();
    const add = (name: string, due?: string) =>
      of.polis('project', name, of.company, due ? { due } : {});
    add('Поздний', '2027-05-01');
    add('Ранний', '2027-02-01');
    const stuck = add('Ящик');
    of.note(stuck, 'Стоим', on(13), { blocker: 'Стоим' });
    const ids = of.of(of.company).projects?.map(({ polisId }) => polisId);
    expect(of.names(ids)).toEqual(['Ящик', 'Ранний', 'Поздний', 'Сайт']);
  });

  it('проект, о чьём деле «Проекты» не знают, строку не теряет', () => {
    const of = new DeedsStand();
    const shop = of.polis('project', 'Лавка', of.company, 'unknown');
    of.note(shop, 'Открылись', at(10));
    expect(of.row(shop)).toEqual({
      ...{ polisId: shop, goalsTotal: 0, outside: { count: 1 } },
    });
  });
});

describe('placeDeeds: проект, внутри которого проекты', () => {
  /** «Сайт» с «Лавкой», а в ней «Касса». */
  const withInside = (of = new DeedsStand()) => {
    const shop = of.polis('project', 'Лавка', of.site);
    const till = of.polis('project', 'Касса', shop);
    return { of, shop, till };
  };
  const rowsOf = (of: DeedsStand, place: string) =>
    of.names(of.of(place).projects?.map(({ polisId }) => polisId));

  it('двигался внутренний — итог и у внешнего, а своей строки у компании нет', () => {
    const { of, shop, till } = withInside();
    of.note(of.goal('Чеки', { in: till }), 'Печатает', at(10));
    expect(of.of(till)).not.toHaveProperty('projects');
    for (const above of [shop, of.site]) {
      const { projects, ...own } = of.of(above);
      expect([own, projects?.[0]]).toEqual([{ goalsTotal: 0 }, of.row(till)]);
      expect(projects).toHaveLength(1);
    }
    expect(rowsOf(of, of.company)).toEqual(['Касса']);
    expect(of.of(of.company).steps).toEqual({ started: 1 });
  });

  it('строки — на любой глубине и в порядке компании; счёт, помехи и «Текущие» — свои', () => {
    const { of, shop, till } = withInside();
    of.note(of.goal('Витрина'), 'Собрали', at(10));
    of.note(of.site, 'Сверились', at(9));
    of.note(of.goal('Полки', { in: shop }), 'Прибили', at(10));
    of.note(till, 'Стоим', at(10), { blocker: 'Нет ленты' });
    expect(rowsOf(of, of.site)).toEqual(['Касса', 'Лавка']);
    const { projects, ...own } = of.of(of.site);
    expect(projects).toEqual(
      [till, shop].map((one) => of.row(one)).filter((row) => row !== undefined),
    );
    expect(own).toMatchObject({
      ...{ goalsTotal: 1, steps: { started: 1 }, outside: { count: 1 } },
    });
    expect(own).not.toHaveProperty('blockers');
    expect(of.row(of.site)).not.toHaveProperty('projects');
    expect(of.row(of.site)).not.toHaveProperty('blockersTotal');
    expect(rowsOf(of, of.company)).toEqual(['Касса', 'Лавка', 'Сайт']);
    expect(of.of(of.company).steps).toEqual({ started: 2 });
  });

  it('неделя: открытые внутренние — строками, и движение в них — не тишина', () => {
    const { of, shop, till } = withInside(new DeedsStand().week());
    expect(rowsOf(of, of.site)).toEqual(['Касса', 'Лавка']);
    expect(of.all().get(of.site)?.moved).toBe(false);
    of.note(till, 'Печатает', on(13));
    const moved = [of.site, shop, till].map((one) => of.all().get(one)?.moved);
    expect(moved).toEqual([true, true, true]);
    expect(rowsOf(of, of.company)).toEqual(['Касса', 'Лавка', 'Сайт']);
  });

  it('внешний закрыт раньше или заведён после, внутри работают — итог есть, строки у компании нет', () => {
    for (const of of [new DeedsStand(), new DeedsStand().week()]) {
      const closed = { closed: { at: on(5), by: VERA } };
      const late = { since: { at: on(19) } };
      const old = of.polis('project', 'Старый', of.company, closed);
      const fresh = of.polis('project', 'Новый', of.company, late);
      for (const [name, above] of Object.entries({
        Лавка: old,
        Касса: fresh,
      })) {
        const inside = of.polis('project', name, above);
        of.note(inside, 'Открылись', at(10));
        expect(rowsOf(of, above)).toEqual([name]);
        expect(of.row(above)).toBeUndefined();
        expect(of.row(inside)).toBeDefined();
      }
    }
  });

  it('помеченный внутренний — одно имя и внешнего не двигает, в неделе его нет', () => {
    const { of, shop, till } = withInside();
    of.note(shop, 'Тайна', at(10), { blocker: 'Тайна' });
    of.mark(shop);
    expect(of.all().size).toBe(0);
    of.note(of.site, 'Сверились', at(10));
    expect(of.of(of.site).projects).toEqual([{ polisId: shop }]);
    of.week();
    expect(of.of(of.site)).not.toHaveProperty('projects');
    expect(of.has(till)).toBe(false);
  });

  it('рассказанный внутренний — начало рассказа, и это движение внешнего', () => {
    const { of, shop } = withInside();
    of.note(of.goal('Полки', { in: shop }), 'Стоим', at(9), { blocker: 'Да' });
    of.tell(shop, 'Открылись.');
    expect(of.of(of.site)).toEqual({
      ...{ goalsTotal: 0, projects: [{ polisId: shop, brief: 'Открылись.' }] },
    });
  });
});

describe('placeDeeds: помеченное и присланное', () => {
  const told = {
    text: 'Прошли урок. Двое сдали работы.',
    made: 'app',
  } as const;

  it('рассказ о проекте: строка со словами и без дел, своей структуры нет', () => {
    const of = new DeedsStand();
    const goal = of.goal('Урок');
    of.note(goal, 'Сдали', at(10), { blocker: 'Нет ключа' });
    of.tell(of.site, told.text);
    expect([of.has(of.site), of.has(goal)]).toEqual([false, false]);
    expect(of.row(of.site)).toEqual({ polisId: of.site, brief: told.text });
    expect(of.of(of.company)).not.toHaveProperty('steps');
  });

  it('рассказ о цели: строка с brief и состоянием; своей структуры нет', () => {
    const of = new DeedsStand();
    const goal = of.goal('Урок');
    const inCompany = of.goal('Отпуск', { in: of.company });
    of.tell(goal, told.text);
    of.tell(inCompany, told.text);
    const state = { step: 'started', at: on(1) } as const;
    expect(of.has(goal)).toBe(false);
    expect(of.of(of.site).goals).toEqual([
      {
        ...{ goalId: goal, state: { ...state, people: [BORIS] }, count: 0 },
        brief: told.text,
      },
    ]);
    expect(of.row(inCompany)).toEqual({
      ...{ polisId: of.company, goalId: inCompany, state, brief: told.text },
    });
    expect(of.of(of.company).steps).toEqual({ started: 2 });
  });

  it('помечен, не прислали: в дне строка с одним именем, в неделе её нет', () => {
    const say = (of: DeedsStand) => {
      const shop = of.polis('project', 'Лавка', of.company);
      of.note(shop, 'Тайна', at(10), { blocker: 'Тайна' });
      of.note(of.site, 'Открыто', at(10));
      of.mark(shop);
      return { shop, of };
    };
    const { of, shop } = say(new DeedsStand());
    expect([of.has(shop), of.row(shop)]).toEqual([false, { polisId: shop }]);
    const week = say(new DeedsStand().week());
    expect([week.of.has(shop), week.of.row(shop)]).toEqual([false, undefined]);
  });

  it('одни «Данных нет» компанию не двигают, закрытый помеченный не назван', () => {
    const of = new DeedsStand();
    of.mark(of.site);
    expect(of.all().size).toBe(0);
    const closed = { closed: { at: on(5), by: VERA } };
    const old = of.polis('project', 'Старый', of.company, closed);
    of.mark(old);
    of.note(of.company, 'Собрались', at(10));
    const help = of.polis('department', 'Отдел', of.company, closed);
    const shop = of.polis('project', 'Лавка', of.company, 'over');
    of.mark(help, shop);
    expect([old, help, shop].map((one) => of.row(one))).toEqual([
      ...[undefined, undefined, undefined],
    ]);
    expect(of.row(of.site)).toEqual({ polisId: of.site });
  });

  it('помеченный проект и с записями компанию не двигает', () => {
    const of = new DeedsStand();
    of.note(of.site, 'Тайна', at(10));
    of.mark(of.site);
    expect(of.all().size).toBe(0);
  });

  it('рассказ о цели с вложенными: в счёт компании она входит сама', () => {
    const of = new DeedsStand().week();
    const inside = { in: of.company };
    const outer = of.goal('Курс', inside);
    of.goal('Глава 1', { ...inside, goalId: outer });
    of.goal('Глава 2', { ...inside, goalId: outer });
    expect(of.of(of.company).steps).toEqual({ next: 2 });
    of.tell(outer, told.text);
    expect(of.of(of.company).steps).toEqual({ started: 1 });
  });

  it('помехи рассказанного и всего под ним выше не идут и порядка не меняют', () => {
    const { of, catalog, search } = withNested();
    const fair = of.polis('project', 'Ярмарка', of.company);
    of.note(of.site, 'Переезд', at(9));
    of.note(catalog, 'Стоим', at(9), { blocker: 'Стоим' });
    of.note(search, 'Стоим', at(10), { blocker: 'Стоим' });
    of.note(fair, 'Стоим', at(10), { blocker: 'Стоим' });
    of.note(of.goal('Касса', { in: fair }), 'Ждём', at(9), { blocker: 'Ждём' });
    of.tell(search, told.text);
    expect(of.of(catalog).blockers).toMatchObject([{ goalId: catalog }]);
    of.tell(catalog, told.text);
    of.tell(fair, told.text);
    expect(of.of(of.site)).not.toHaveProperty('blockers');
    const rows = of.of(of.company).projects ?? [];
    expect(rows.map(({ polisId }) => polisId)).toEqual([of.site, fair]);
  });

  it('помеченная цель в проекте: состояние и число записей, а задач и слов нет', () => {
    const of = new DeedsStand();
    const goal = of.goal('Зарплаты', { due: '2027-02-01' });
    of.done(goal, 'Тайная задача', at(10));
    of.note(goal, 'Тайна', at(11));
    of.mark(goal);
    expect(of.has(goal)).toBe(false);
    expect(of.of(of.site).goals).toEqual([
      {
        ...{ goalId: goal, count: 2 },
        state: { step: 'started', at: on(1), people: [BORIS] },
      },
    ]);
  });

  it('рассказ о подразделении — его строка; проекты внутри рядом, если они не в нём', () => {
    const say = (alone?: true) => {
      const of = new DeedsStand();
      const help = of.polis('department', 'Поддержка', of.company);
      const shop = of.polis('project', 'Лавка', help);
      of.note(shop, 'Открылись', at(10));
      of.tell(help, told.text, { alone });
      return of.of(of.company).projects?.map(({ polisId }) => polisId);
    };
    const [help, shop] = [testUuid('Поддержка'), testUuid('Лавка')];
    expect(say(true)?.toSorted()).toEqual([help, shop].toSorted());
    expect(say()).toEqual([help]);
  });

  it('рассказ о подразделении — уже и о целях прямо в нём: строк у них нет', () => {
    const of = new DeedsStand();
    const help = of.polis('department', 'Поддержка', of.company);
    of.note(of.goal('Почта', { in: help }), 'Разобрали', at(10));
    of.tell(help, told.text);
    expect(of.of(of.company).projects).toEqual([
      { polisId: help, brief: told.text },
    ]);
  });

  it('помеченное подразделение — одна строка с именем, внутри ничего', () => {
    const of = new DeedsStand();
    const help = of.polis('department', 'Поддержка', of.company);
    of.note(of.polis('project', 'Лавка', help), 'Тайна', at(10));
    of.note(of.site, 'Открыто', at(10));
    of.mark(help);
    const rows = of.of(of.company).projects ?? [];
    expect(rows.map(({ polisId }) => polisId).toSorted()).toEqual(
      [help, of.site].toSorted(),
    );
    expect(of.row(help)).toEqual({ polisId: help });
  });
});
