import { describe, expect, it } from 'bun:test';
import {
  ANN,
  BORIS,
  clock,
  compose,
  FLOW,
  goal,
  LONG,
  PAY,
  PLACES,
  polis,
  RECORDS,
  REFUND,
  SITE,
  silent,
  work,
} from './summary-day.fixture';
import type { DayRecord, Place } from './summary-place';

// Помеченное дело: внутрь за записями людей не ходим, ни сюда, ни выше.

const CO = polis('co', 'company', 'Мастерская');
const [ONE, TWO] = [
  goal('one', 'Урок 1', 'flow'),
  goal('two', 'Урок 2', 'flow'),
];
const SCHOOL: readonly Place[] = [CO, FLOW, ONE, TWO];
const sent = (id: string, at: Place, text: string): DayRecord => ({
  ...work(id, at, clock(12), { app: 'school', text }),
  kind: 'report',
});
const human = work('h1', ONE, clock(9), {
  ...{ personId: ANN, topic: 'Оплата', text: 'Приняли оплату лично' },
  blocker: 'Нет чека',
});
const flow = { marked: ['flow'] };
const ids = (entered: readonly { readonly id: string }[] = []) =>
  entered.map(({ id }) => id).toSorted();

describe('SummaryDay — помеченное', () => {
  it('О79: прислало приложение — его слова; работа внутри не вошла, помехи нет и выше', () => {
    const other = work('p1', PAY, clock(8), { personId: BORIS, text: 'Чеки' });
    const site = [polis('site', 'project', 'Сайт', 'co'), PAY];
    const told = {
      ...sent('s1', FLOW, 'Прошли урок'),
      people: [{ personId: BORIS, text: 'Сдал' }],
    };
    const { summaries, raw } = compose(
      [...SCHOOL, ...site],
      [human, told, other],
      undefined,
      flow,
    );
    expect(summaries.get('flow')).toMatchObject({
      ...{ text: 'Прошли урок', made: 'app', alone: true, blockers: [] },
      people: [{ personId: BORIS, text: 'Сдал' }],
      entered: [{ kind: 'report', id: 's1' }],
    });
    expect(summaries.has('one')).toBe(false);
    // Модель звали один раз — о компании; слова школы — в посылке.
    expect(raw).toHaveLength(1);
    expect(raw[0]).toContain('Прошли урок');
    expect(raw[0]).not.toContain('лично');
    expect(summaries.get('co')?.blockers).toEqual([]);
    expect(ids(summaries.get('co')?.entered)).toEqual(['p1', 's1']);
  });

  it('без метки помеха под рассказом приложения видна, как прежде', () => {
    const { summaries } = compose(SCHOOL, [human, sent('s1', FLOW, 'Урок')]);
    expect(summaries.get('flow')?.blockers).toHaveLength(1);
  });

  it('помечена цель внутри полиса, о котором рассказало приложение, — её помехи нет', () => {
    const records = [human, sent('s1', FLOW, 'Урок')];
    const passed = { marked: ['one'] };
    const { summaries } = compose(SCHOOL, records, undefined, passed);
    expect(summaries.get('flow')?.blockers).toEqual([]);
  });

  it('О80: не прислали — «Данных нет» там, где метка; у цели внутри и у закрытого — итога нет', () => {
    const { summaries, raw } = compose(SCHOOL, [human], undefined, flow);
    expect([...summaries]).toEqual([
      [
        'flow',
        {
          ...{ text: 'Данных нет', made: 'none' },
          ...{ people: [], blockers: [], entered: [] },
        },
      ],
    ]);
    expect(raw).toEqual([]);
    const closed = [CO, { ...FLOW, closed: true }, ONE];
    const none = compose(closed, [human], undefined, flow);
    expect([none.summaries.size, none.isComplete]).toEqual([0, true]);
  });

  it('отчёт приложения о человеке — не итог: нужен общий', () => {
    const about = { ...sent('s1', ONE, 'Сдал урок'), personId: BORIS };
    const { summaries } = compose(SCHOOL, [about], undefined, flow);
    expect(summaries.get('flow')?.made).toBe('none');
  });

  it('О81: «Данных нет» выше не идёт — ни итогом, ни в посылку', () => {
    const quiet = compose(SCHOOL, [human], undefined, flow);
    expect(quiet.summaries.has('co')).toBe(false);
    const site = polis('site', 'project', 'Сайт', 'co');
    const long = work('w1', site, clock(8), { personId: ANN, text: LONG });
    const passed = { ...flow, giveUp: true };
    const busy = compose([...SCHOOL, site], [human, long], silent, passed);
    expect(ids(busy.summaries.get('co')?.entered)).toEqual(['w1']);
    expect(busy.summaries.get('co')?.text).not.toContain('Данных нет');
    expect(busy.raw.join()).not.toContain('Данных нет');
  });

  it('О82: общего нет, есть об одной цели — её текст, и длинный; о двух — перечень', () => {
    const one = sent('s1', ONE, LONG);
    const single = compose(SCHOOL, [human, one], undefined, flow);
    expect(LONG.length).toBeGreaterThan(500);
    expect(single.summaries.get('flow')).toMatchObject({
      ...{ text: LONG, made: 'app', people: [], blockers: [] },
      entered: [{ kind: 'report', id: 's1' }],
    });
    const two = sent('s2', TWO, 'Прошли второй');
    const both = compose([FLOW, ONE, TWO], [human, one, two], undefined, flow);
    expect(both.raw).toEqual([]);
    const { made, text, entered } = both.summaries.get('flow') ?? {};
    expect(made).toBe('list');
    expect(text).toContain('Урок 2: Прошли второй');
    expect(ids(entered)).toEqual(['s1', 's2']);
  });

  it('О83: поздняя запись изнутри помеченного — не в посылке выше', () => {
    const late = work('h2', ONE, clock(14), { personId: ANN, text: 'Вышло' });
    const site = polis('site', 'project', 'Сайт', 'co');
    const own = [clock(6), clock(7)].map((at, i) =>
      work(`w${i}`, site, at, {
        personId: ANN,
        text: 'Готово',
        blocker: 'Ждём',
      }),
    );
    const places = [...SCHOOL, site];
    const near = work('t1', CO, clock(10), { personId: ANN, text: 'Созвон' });
    const all = [...own, late, near];
    expect(compose(places, all).sent.get('co')?.later).toContainEqual(
      expect.objectContaining({ text: 'Вышло' }),
    );
    const marked = compose(places, all, undefined, flow);
    expect(JSON.stringify(marked.sent.get('co'))).not.toContain('Вышло');
  });

  it('метку поставили, пока потока ждала модель: записанное о людях внизу в него не идёт', () => {
    const more = work('h2', TWO, clock(10), { personId: ANN, text: LONG });
    const before = compose(SCHOOL, [human, more], silent);
    expect(before.summaries.has('one')).toBe(true);
    const passed = { ...flow, ready: before.summaries };
    const after = compose(SCHOOL, [human, more], silent, passed);
    expect(after.summaries.get('flow')?.made).toBe('none');
    expect(after.isComplete).toBe(true);
  });

  /** Собрали без метки, пометили поток, а компанию собирают после. */
  const markedLater = (records: readonly DayRecord[], giveUp = false) => {
    const site = polis('site', 'project', 'Сайт', 'co');
    const own = work('w1', site, clock(8), { personId: ANN, text: 'Вёрстка' });
    const all = [...records, own];
    const places = [...SCHOOL, site];
    const ask = giveUp ? silent : undefined;
    const { summaries } = compose(places, all, ask, { giveUp });
    const ready = new Map(summaries);
    ready.delete('co');
    const passed = { ...flow, ready };
    const { raw, ...after } = compose(places, all, undefined, passed);
    expect(after.summaries.get('flow')).toEqual(summaries.get('flow'));
    return { flow: ready.get('flow'), co: after.summaries.get('co'), raw };
  };

  it('О89: пометили собранное — выше идёт присланное приложением, прежний итог и помехи — нет', () => {
    const more = work('h2', TWO, clock(10), { personId: ANN, text: 'Лично' });
    const told = sent('s1', ONE, 'Прошли урок');
    const { flow, co, raw } = markedLater([human, more, told]);
    expect([flow?.made, flow?.blockers.length]).toEqual(['model', 1]);
    expect(raw).toHaveLength(1);
    expect(raw[0]).toContain('Прошли урок');
    expect(raw[0]).not.toMatch(/лично|чека/i);
    expect(co?.blockers).toEqual([]);
    expect(ids(co?.entered)).toEqual(['s1', 'w1']);
  });

  it('О89: ничего не прислали — выше о помеченном ни слова, и из перечня', () => {
    const more = work('h2', TWO, clock(10), { personId: ANN, text: 'Лично' });
    for (const giveUp of [false, true]) {
      const { flow, co, raw } = markedLater([human, more], giveUp);
      expect(flow?.made).toBe(giveUp ? 'list' : 'model');
      expect(raw).toEqual([]);
      expect(co).toMatchObject({ text: 'Вёрстка', made: 'record' });
      expect([co?.blockers, ids(co?.entered)]).toEqual([[], ['w1']]);
    }
  });

  it('О89: рассказало приложение — его слова идут, помехи людей под ними — нет', () => {
    const { flow, co, raw } = markedLater([human, sent('s1', FLOW, 'Урок')]);
    expect([flow?.made, flow?.blockers.length]).toEqual(['app', 1]);
    expect(raw[0]).toContain('Урок');
    expect(raw[0]).not.toContain('чека');
    expect([co?.blockers, ids(co?.entered)]).toEqual([[], ['s1', 'w1']]);
  });

  it('О89: общий отчёт пришёл уже после итога — выше идёт он', () => {
    const more = work('h2', ONE, clock(10), { personId: ANN, text: LONG });
    const { summaries } = compose([FLOW, ONE], [human, more]);
    const late = [human, more, sent('s1', FLOW, 'Прошли урок')];
    const passed = { ...flow, ready: summaries };
    const co = compose(SCHOOL, late, undefined, passed).summaries.get('co');
    expect(co).toMatchObject({ text: 'Прошли урок', made: 'app' });
    expect(ids(co?.entered)).toEqual(['s1']);
  });

  it('О89: модель пересказала присланное — выше оно само, а не пересказ', () => {
    const two = [sent('s1', ONE, 'Первый'), sent('s2', TWO, 'Второй')];
    const { flow, raw } = markedLater(two);
    expect(flow?.made).toBe('model');
    expect(raw[0]).toContain('Урок 1: Первый');
  });

  it('О89: внешнюю собрали, потом пометили вложенную — её помеха выше не идёт', () => {
    const own = work('w1', PAY, clock(8), {
      ...{ personId: ANN, topic: 'Касса', text: 'Касса готова' },
      blocker: 'Нет кассира',
    });
    const inner = work('w2', REFUND, clock(9), {
      ...{ personId: ANN, topic: 'Правила', text: 'Правила готовы' },
      blocker: 'Юрист не ответил',
    });
    const told = sent('s1', PAY, 'Рассказ приложения');
    const near = work('w3', SITE, clock(10), { personId: ANN, text: 'Созвон' });
    for (const records of [
      [own, inner, near],
      [own, inner, near, told],
    ]) {
      const { summaries } = compose(PLACES, records);
      expect(summaries.get('pay')?.blockers).toHaveLength(2);
      const ready = new Map(
        ['refund', 'pay'].flatMap((id) => {
          const summary = summaries.get(id);
          return summary ? [[id, summary] as const] : [];
        }),
      );
      const passed = { marked: ['refund'], ready };
      const after = compose(PLACES, records, undefined, passed);
      for (const id of ['site', 'co']) {
        const { blockers = [] } = after.summaries.get(id) ?? {};
        expect(blockers.map((b) => b.text)).toEqual(['Нет кассира']);
      }
      expect(after.raw.length).toBeGreaterThan(0);
      expect(after.raw.join()).not.toContain('Юрист');
    }
  });

  it('обычный день: метка на потоке остального не меняет', () => {
    const [plain, marked] = [[], ['flow']].map(
      (marked) => compose(PLACES, RECORDS, undefined, { marked }).summaries,
    );
    for (const id of ['refund', 'pay', 'site', 'dep']) {
      expect(marked?.get(id)).toEqual(plain?.get(id));
    }
  });
});
