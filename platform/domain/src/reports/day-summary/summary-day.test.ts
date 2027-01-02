import { describe, expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import { ANN, at, BORIS, DeedsStand, on, VERA } from '../deeds/deeds.fixture';
import { compose, enteredOf } from './summary-day.fixture';

/** Сайт с оплатой, в ней возврат, и тихий поиск. */
function shop() {
  const of = new DeedsStand();
  const [pay, search] = [of.goal('Оплата'), of.goal('Поиск')];
  const refund = of.goal('Возврат', { goalId: pay });
  return { of, pay, search, refund };
}

describe('composeDay — что двигалось', () => {
  it('О40: запись вложенной цели вошла во всё над ней, у тихого места итога нет', () => {
    const { of, pay, refund } = shop();
    of.polis('department', 'Поддержка', of.company);
    of.note(refund, 'Правила готовы', at(10));
    const day = compose(of);
    const moved = [refund, pay, of.site, of.company];
    expect([...day.keys()].toSorted()).toEqual(moved.toSorted());
    for (const id of moved) {
      expect(day.get(id)?.made).toBe('deeds');
      expect(day.get(id)?.words).toBeUndefined();
      expect(enteredOf(of, day.get(id))).toEqual(['Правила готовы']);
    }
  });

  it('О41: ни записей, ни движения — нет и итогов; открытые задачи их не дают', () => {
    const { of, pay } = shop();
    of.task(pay, 'Сверить чеки');
    of.task(of.site, 'Позвонить в банк');
    expect(compose(of).size).toBe(0);
  });

  it('приняли цель, а записей не было — итог есть у неё и у всех над ней, вошедших нет', () => {
    const { of, pay } = shop();
    const given = of.goal('Чеки', {
      goalId: pay,
      closed: { at: at(11), by: VERA },
    });
    const day = compose(of);
    const moved = [given, pay, of.site, of.company];
    expect([...day.keys()].toSorted()).toEqual(moved.toSorted());
    for (const id of moved) expect(day.get(id)?.entered).toEqual([]);
    expect(day.get(given)?.deeds?.state).toEqual({
      ...{ step: 'accepted', at: at(11), people: [VERA] },
    });
  });

  it('сделана одна задача — итог есть', () => {
    const { of, pay } = shop();
    of.done(pay, 'Сверить чеки', at(10));
    expect(compose(of).get(pay)?.deeds?.tasks?.done).toHaveLength(1);
  });

  it('О42: одна запись — тема с одной записью, отдельного вида у неё нет', () => {
    const { of, pay } = shop();
    of.note(pay, 'Сверили', at(10), { topic: 'Чеки' });
    expect(compose(of).get(pay)).toMatchObject({
      made: 'deeds',
      deeds: {
        topics: [{ topic: 'Чеки', text: 'Сверили', count: 1, people: [ANN] }],
      },
    });
  });

  it('порядок, в каком записи прочли, ничего не меняет', () => {
    const [straight, mixed] = [false, true].map((isMixed) => {
      const { of, pay, refund } = shop();
      const notes: [string, string, number][] = [
        [pay, 'Сверили', at(10)],
        [refund, 'Вернули', at(9)],
        // В один миг: первой — с меньшим id.
        [of.site, 'Собрались', at(11)],
        [of.site, 'Разошлись', at(11)],
      ];
      const said = { topic: 'Чеки', blocker: 'Нет кассы' };
      for (const [place, text, when] of isMixed ? notes.reverse() : notes) {
        of.note(place, text, when, { ...said, blocker: `${text}: нет кассы` });
      }
      of.send(of.company, isMixed ? 'Раз' : 'Раз', { at: at(12) });
      return [...compose(of)];
    });
    expect(mixed).toEqual(straight);
  });

  it('О62: внешняя цель стала полисом — запись вложенной входит в его итог', () => {
    const of = new DeedsStand();
    const own = of.polis('project', 'Прежде цель', of.company);
    const inner = of.goal('Вложенная', { goalId: own, in: of.site });
    of.note(inner, 'Сделали', at(10));
    expect(enteredOf(of, compose(of).get(own))).toEqual(['Сделали']);
  });

  it('О44: общего отчёта нет — отчёт о человеке вошёл числом, темой не стал', () => {
    const { of, pay } = shop();
    of.send(pay, 'Сдал урок', { personId: BORIS });
    const { deeds, ...summary } = compose(of).get(pay) ?? { entered: [] };
    expect([deeds?.count, deeds?.topics]).toEqual([1, undefined]);
    expect(enteredOf(of, summary)).toEqual(['Сдал урок']);
    expect(JSON.stringify(deeds)).not.toContain('Сдал урок');
  });

  it('рассказ о цели, ушедшей из полиса, — темой у проекта, под её именем', () => {
    const { of } = shop();
    of.send(of.site, 'Сдали кассу', { gone: 'Касса', minutes: 30 });
    const site = compose(of).get(of.site);
    expect(site).toMatchObject({
      ...{ made: 'deeds', minutes: 30 },
      deeds: { topics: [{ topic: 'Касса', text: 'Сдали кассу', count: 1 }] },
    });
    expect(enteredOf(of, site)).toEqual(['Сдали кассу']);
  });
});

describe('composeDay — рассказало приложение', () => {
  it('О43: его текст и строки о людях — итог; записи людей в него не вошли', () => {
    const { of, pay } = shop();
    of.send(of.site, 'Прошли урок 3', {
      people: [{ personId: BORIS, text: 'Сдал работу' }],
    });
    of.send(pay, 'Борис сдал', { personId: BORIS });
    of.note(pay, 'Уточнила задание', at(14));
    of.note(of.company, 'Собрались', at(9));
    const day = compose(of);
    expect(day.get(of.site)).toMatchObject({
      ...{ made: 'app', alone: true },
      words: {
        text: 'Прошли урок 3',
        people: [{ personId: BORIS, text: 'Сдал работу' }],
        blockers: [],
      },
    });
    expect(day.get(of.site)?.deeds).toBeUndefined();
    expect(enteredOf(of, day.get(of.site))).toEqual([
      ...['Борис сдал', 'Прошли урок 3'],
    ]);
    // Цели под рассказом своего итога не дают.
    expect(day.has(pay)).toBe(false);
    expect(enteredOf(of, day.get(of.company))).toEqual([
      ...['Борис сдал', 'Прошли урок 3', 'Собрались'],
    ]);
    const [row] = day.get(of.company)?.deeds?.projects ?? [];
    expect(row).toMatchObject({ polisId: of.site, brief: 'Прошли урок 3' });
  });

  it('записи другого приложения под рассказом не вошли', () => {
    const { of, pay } = shop();
    of.send(of.site, 'Прошли урок 3');
    of.send(pay, 'Чужое', { app: 'u7-dev', personId: BORIS });
    const day = compose(of);
    for (const id of [of.site, of.company]) {
      expect(enteredOf(of, day.get(id))).toEqual(['Прошли урок 3']);
    }
  });

  it('О56, О57: проект под рассказом подразделения собран; помеха человека видна, запись — нет', () => {
    const of = new DeedsStand();
    const help = of.polis('department', 'Набор', of.company);
    const form = of.goal('Анкеты', { in: help });
    const flow = of.polis('project', 'Поток', help);
    of.send(help, 'Набрали');
    of.note(form, 'Анкета', at(9), { blocker: 'Сервер упал' });
    of.note(flow, 'Вход', at(9), { blocker: 'Нет ключей' });
    const day = compose(of);
    expect(day.has(form)).toBe(false);
    expect(day.get(flow)?.made).toBe('deeds');
    expect(enteredOf(of, day.get(help))).toEqual(['Набрали']);
    expect(enteredOf(of, day.get(of.company))).toEqual(['Вход', 'Набрали']);
    const { blockers = [] } = day.get(help)?.words ?? {};
    expect(blockers.map(({ text }) => text)).toEqual(['Сервер упал']);
  });

  it('о цели и о полисе над ней — у каждого свои слова, а выше — полиса', () => {
    const { of, pay } = shop();
    of.send(pay, 'Оплату сверили', { minutes: 60 });
    of.send(of.site, 'Сайт вышел', { minutes: 90 });
    const day = compose(of);
    expect(day.get(pay)?.words?.text).toBe('Оплату сверили');
    expect(enteredOf(of, day.get(pay))).toEqual(['Оплату сверили']);
    expect(day.get(of.company)?.minutes).toBe(90);
  });

  it('два общих отчёта — подряд, человек — одной строкой', () => {
    const { of } = shop();
    const people = [{ personId: BORIS, text: 'Сдал работу' }];
    of.send(of.site, 'Прошли урок 4', { people, at: at(13) });
    of.send(of.site, 'Прошли урок 3', { people });
    const { words } = compose(of).get(of.site) ?? {};
    expect(words?.text).toBe('Прошли урок 3\n\nПрошли урок 4');
    expect(words?.people).toEqual([
      { personId: BORIS, text: 'Сдал работу; Сдал работу' },
    ]);
  });

  it('длинный рассказ — до 4000 знаков, людей — до 50, о каждом — до 500', () => {
    const { of } = shop();
    const people = Array.from({ length: 51 }, (_, i) => ({
      personId: testUuid(`${i}`),
      text: 'слово '.repeat(100),
    }));
    of.send(of.site, 'слово '.repeat(900), { people });
    const { words } = compose(of).get(of.site) ?? {};
    expect(words?.text.length).toBeGreaterThan(3900);
    expect(words?.text.length).toBeLessThanOrEqual(4000);
    expect(words?.people).toHaveLength(50);
    const [first] = words?.people ?? [];
    expect(first?.text?.length).toBeGreaterThan(450);
    expect(first?.text?.length).toBeLessThanOrEqual(500);
  });

  it('о самой компании — строк о людях нет', () => {
    const { of } = shop();
    of.send(of.company, 'День удался', {
      people: [{ personId: BORIS, text: 'Сдал' }],
    });
    expect(compose(of).get(of.company)?.words?.people).toEqual([]);
  });

  it('под рассказом о цели проект складывается из дел, цель в нём — строкой с началом', () => {
    const { of, pay, search } = shop();
    of.send(pay, 'Оплату сверили');
    of.note(search, 'Нашли', on(11));
    const { deeds } = compose(of).get(of.site) ?? {};
    const briefs = deeds?.goals?.map(({ goalId, brief }) => [goalId, brief]);
    expect(new Map(briefs as [string, string | undefined][])).toEqual(
      new Map([
        [pay, 'Оплату сверили'],
        [search, undefined],
      ]),
    );
  });
});
