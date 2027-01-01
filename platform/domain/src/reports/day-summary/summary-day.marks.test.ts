import { describe, expect, it } from 'bun:test';
import { ANN, at, BORIS, DeedsStand, on, VERA } from '../deeds/deeds.fixture';
import { compose, enteredOf } from './summary-day.fixture';

// Помеченное дело: внутрь за записями людей не ходим, ни сюда, ни выше.

/** Школа: помеченный поток с двумя уроками, в первом — запись с помехой. */
function school() {
  const of = new DeedsStand();
  const flow = of.polis('project', 'Поток', of.company);
  const [one, two] = ['Урок 1', 'Урок 2'].map((name) =>
    of.goal(name, { in: flow }),
  ) as [string, string];
  of.note(one, 'Приняли лично', at(9), { blocker: 'Нет чека' });
  return { of, flow, one, two };
}
const LONG = `Перебрали заявки. ${'Проверили ещё одну группу, причина та же. '.repeat(20)}`;

describe('composeDay — помеченное', () => {
  it('О79: прислало приложение — его слова; работа внутри не вошла, помехи нет', () => {
    const { of, flow, one } = school();
    of.mark(flow);
    of.send(flow, 'Прошли урок', {
      people: [{ personId: BORIS, text: 'Сдал' }],
    });
    of.note(of.site, 'Вёрстка', at(8));
    const day = compose(of);
    expect(day.get(flow)).toMatchObject({
      ...{ made: 'app', alone: true },
      words: {
        text: 'Прошли урок',
        people: [{ personId: BORIS, text: 'Сдал' }],
        blockers: [],
      },
    });
    expect(enteredOf(of, day.get(flow))).toEqual(['Прошли урок']);
    expect(day.has(one)).toBe(false);
    const company = day.get(of.company);
    expect(enteredOf(of, company)).toEqual(['Вёрстка', 'Прошли урок']);
    expect(JSON.stringify(company?.deeds)).not.toMatch(/лично|чека/);
    const rows = company?.deeds?.projects ?? [];
    const row = rows.find(({ polisId }) => polisId === flow);
    expect(row).toEqual({ polisId: flow, brief: 'Прошли урок' });
  });

  it('без метки помеха под рассказом приложения видна, как прежде', () => {
    const { of, flow } = school();
    of.send(flow, 'Урок');
    expect(compose(of).get(flow)?.words?.blockers).toHaveLength(1);
  });

  it('под рассказом приложения: помеху закрытого к концу дня не показываем, закрытого позже — да', () => {
    const shown = [at(20), on(13)].flatMap((when) => {
      const of = new DeedsStand();
      const closed = { at: when, by: VERA };
      const flow = of.polis('project', 'Поток', of.company, { closed });
      const lesson = of.goal('Урок', { closed });
      of.send(flow, 'Прошли');
      of.send(of.site, 'Прошли');
      of.note(flow, 'Сели', at(9), { blocker: 'Нет света' });
      of.note(lesson, 'Приняли', at(9), { blocker: 'Нет чека' });
      const day = compose(of);
      return [flow, of.site].map((id) =>
        day.get(id)?.words?.blockers.map(({ text }) => text),
      );
    });
    expect(shown).toEqual([[], [], ['Нет света'], ['Нет чека']]);
  });

  it('под рассказом приложения: позже в той же теме записали без помехи — она с пометкой', () => {
    const { of, flow, two } = school();
    of.send(flow, 'Урок');
    of.note(two, 'Ждём', at(8), { topic: 'Ключи', blocker: 'Нет ключей' });
    of.note(two, 'Открыли', at(10), { topic: 'ключи' });
    const blockers = compose(of).get(flow)?.words?.blockers;
    expect(blockers?.map((b) => [b.text, b.maybeCleared?.kind])).toEqual([
      ['Нет чека', undefined],
      ['Нет ключей', 'work'],
    ]);
  });

  it('помечена цель внутри полиса, о котором рассказало приложение, — её помехи нет', () => {
    const { of, flow, one } = school();
    of.mark(one);
    of.send(flow, 'Урок');
    const day = compose(of);
    expect(day.get(flow)?.words?.blockers).toEqual([]);
    // И «Данных нет» о ней не говорим: рассказ о полисе — и о ней.
    expect(day.has(one)).toBe(false);
  });

  it('О80: не прислали — «Данных нет» там, где метка, ни слов, ни дел; у цели внутри итога нет', () => {
    const { of, flow } = school();
    of.mark(flow);
    expect([...compose(of)]).toEqual([[flow, { made: 'none', entered: [] }]]);
  });

  it('О80: помеченное закрыли до конца дня — итога нет; закрыли после — есть', () => {
    const none = (when: number) => {
      const { of, flow } = school();
      const closed = { at: when, by: VERA };
      const past = of.polis('project', 'Прежний', of.company, { closed });
      const goal = of.goal('Урок 0', { in: of.site, closed });
      of.mark(flow, past, goal);
      const day = compose(of);
      return [flow, past, goal].map((id) => day.get(id)?.made);
    };
    expect(none(at(20))).toEqual(['none', undefined, undefined]);
    // Позже конца дня, а собирали ещё позже.
    expect(none(at(30))).toEqual(['none', 'none', 'none']);
  });

  it('помеченную цель завели уже после конца дня — итога о ней нет', () => {
    const { of, flow } = school();
    of.mark(of.goal('Урок 9', { in: of.site, since: at(30) }));
    expect(compose(of).has(flow)).toBe(true);
    expect([...compose(of).values()].map(({ made }) => made)).not.toContain(
      'none',
    );
  });

  it('завели после конца дня, а записи за него есть — «Данных нет», и строкой тоже', () => {
    const { of } = school();
    const late = { in: of.company, since: at(30) };
    const [noted, done] = [of.goal('Отпуск', late), of.goal('Отчёт', late)];
    of.mark(noted, done);
    of.note(noted, 'Тайна', at(12));
    const closed = { at: at(13) };
    of.task(done, 'Тайная задача', { state: 'done', closed });
    const day = compose(of);
    for (const goalId of [noted, done]) {
      expect(day.get(goalId)).toEqual({ made: 'none', entered: [] });
      expect(day.get(of.company)?.deeds?.projects).toContainEqual({
        ...{ polisId: of.company, goalId },
        state: { step: 'started', at: at(30) },
      });
    }
  });

  it('под рассказом приложения: цель завели позже и уже закрыли — помеха за день видна', () => {
    const { of, flow } = school();
    const closed = { at: at(40), by: VERA };
    const late = of.goal('Урок 9', { in: flow, since: at(30), closed });
    of.note(late, 'Стоим', at(12), { blocker: 'Нет ключа' });
    of.send(flow, 'Прошли урок');
    const { words } = compose(of).get(flow) ?? {};
    expect(words?.blockers.map(({ text }) => text)).toContain('Нет ключа');
  });

  it('О99: отчёт приложения о человеке — не итог: нужен общий', () => {
    const { of, flow, one } = school();
    of.mark(flow);
    of.send(one, 'Сдал урок', { personId: BORIS, minutes: 45 });
    expect(compose(of).get(flow)).toEqual({ made: 'none', entered: [] });
  });

  it('О81: о помеченном, где не прислали ничего, выше — только имя', () => {
    const { of, flow } = school();
    of.mark(flow);
    of.note(of.site, 'Вёрстка', at(8));
    const company = compose(of).get(of.company);
    expect(enteredOf(of, company)).toEqual(['Вёрстка']);
    const rows = company?.deeds?.projects ?? [];
    expect(rows.find(({ polisId }) => polisId === flow)).toEqual({
      polisId: flow,
    });
  });

  it('метка на всей компании, прислали об одном проекте, — «Данных нет» ни о чём', () => {
    const { of, flow } = school();
    of.mark(of.company);
    of.send(flow, 'Прошли урок');
    const day = compose(of);
    expect([...day.keys()].toSorted()).toEqual([of.company, flow].toSorted());
    expect(day.get(of.company)).toMatchObject({
      ...{ made: 'app', words: { text: 'Прошли урок' } },
    });
    expect(enteredOf(of, day.get(of.company))).toEqual(['Прошли урок']);
  });

  it('О82: общего нет, есть об одной цели — её текст целиком; людей и помех в нём нет', () => {
    const { of, flow, one } = school();
    of.mark(flow);
    of.send(one, LONG, { people: [{ personId: ANN, text: 'Сдала' }] });
    const summary = compose(of).get(flow);
    expect(summary?.made).toBe('app');
    expect(summary?.alone).toBeUndefined();
    expect(summary?.words).toEqual({ text: LONG, people: [], blockers: [] });
    expect(enteredOf(of, summary)).toEqual([LONG]);
  });

  it('О82: о двух целях — строкой о каждой, и это тоже присланное', () => {
    const { of, flow, one, two } = school();
    of.mark(flow);
    of.send(one, LONG);
    of.send(two, 'Прошли второй');
    const day = compose(of);
    const { made, words } = day.get(flow) ?? {};
    expect(made).toBe('app');
    const [first, ...others] = words?.text.split('\n') ?? [];
    expect(first).toStartWith('Урок 1: Перебрали заявки.');
    expect(first?.length).toBeLessThanOrEqual(200);
    expect(others).toEqual(['Урок 2: Прошли второй']);
    expect(enteredOf(of, day.get(flow))).toEqual([LONG, 'Прошли второй']);
    // В строке компании — начало: первая из них.
    const row = day.get(of.company)?.deeds?.projects?.[0];
    expect(row?.brief).toBe(first as string);
  });

  it('рассказ внутри один, в несколько строк, — выше виден не одной первой', () => {
    const { of, flow, one } = school();
    of.mark(flow);
    of.send(one, 'Урок прошёл.\nДвое сдали работы.');
    const day = compose(of);
    expect(day.get(flow)?.words?.text).toBe('Урок прошёл.\nДвое сдали работы.');
    const row = day.get(of.company)?.deeds?.projects?.[0];
    expect(row?.brief).toBe('Урок прошёл. Двое сдали работы.');
  });

  it('в перечне рассказ и слова о человеке — одной строкой, как бы ни писали', () => {
    const { of, flow, one, two } = school();
    of.mark(flow);
    const text = ' Сдала\r\n\tработу\u2028и\u202e ушла\n';
    of.send(one, 'Прошли\n\nпервый', { people: [{ personId: ANN, text }] });
    of.send(two, 'Прошли\tвторой\n');
    const day = compose(of);
    expect(day.get(flow)?.words?.text).toBe(
      'Урок 1: Прошли первый\nУрок 2: Прошли второй',
    );
    expect(day.get(one)?.words?.people).toEqual([
      { personId: ANN, text: 'Сдала работу и ушла' },
    ]);
  });

  it('О82: рассказов больше десяти — десять строк, остальные числом, а вошли все', () => {
    const { of, flow } = school();
    of.mark(flow);
    for (let i = 0; i < 13; i++) {
      of.send(of.goal(`Тема ${i}`, { in: flow }), `Прошли ${i}`);
    }
    const summary = compose(of).get(flow);
    const lines = summary?.words?.text.split('\n') ?? [];
    expect(lines).toHaveLength(11);
    expect(lines.at(-1)).toBe('И ещё 3');
    expect(summary?.entered).toHaveLength(13);
    const [row] = compose(of).get(of.company)?.deeds?.projects ?? [];
    expect(row?.brief).toBe('Тема 0: Прошли 0');
  });

  it('прислано о цели, ушедшей из помеченного полиса, — его рассказ', () => {
    const { of, flow } = school();
    of.mark(flow);
    of.send(flow, 'Сдали кассу', { gone: 'Касса', minutes: 30 });
    const summary = compose(of).get(flow);
    expect(summary).toMatchObject({
      ...{ made: 'app', minutes: 30, words: { text: 'Сдали кассу' } },
    });
    expect(enteredOf(of, summary)).toEqual(['Сдали кассу']);
  });

  it('об ушедшей и об оставшейся — ушедшая первой строкой', () => {
    const { of, flow, one } = school();
    of.mark(flow);
    of.send(one, 'Прошли урок');
    of.send(flow, 'Сдали кассу', { gone: 'Касса' });
    expect(compose(of).get(flow)?.words?.text).toBe(
      'Касса: Сдали кассу\nУрок 1: Прошли урок',
    );
  });

  it('помеченный полис во вложенных: рассказ о подразделении — его, проект внутри — отдельно', () => {
    const of = new DeedsStand();
    const help = of.polis('department', 'Набор', of.company);
    const inner = of.polis('department', 'Звонки', help);
    const flow = of.polis('project', 'Поток', inner);
    of.mark(help);
    of.send(inner, 'Позвонили');
    of.send(flow, 'Прошли урок');
    // Цель под рассказом — уже в нём, второй строки о ней нет.
    of.send(of.goal('Анкеты', { in: inner }), 'Разобрали');
    const summary = compose(of).get(help);
    expect(summary?.words?.text).toBe('Звонки: Позвонили\nПоток: Прошли урок');
    expect(enteredOf(of, summary)).toEqual([
      ...['Позвонили', 'Прошли урок', 'Разобрали'],
    ]);
  });

  it('рассказали о помеченном полисе и о цели глубоко в нём — у цели между ними своего итога нет', () => {
    const { of, flow, one } = school();
    const inner = of.goal('Задание', { in: flow, goalId: one });
    of.mark(flow);
    of.send(flow, 'Прошли урок');
    of.send(inner, 'Сдали');
    const day = compose(of);
    expect([day.has(flow), day.has(one), day.has(inner)]).toEqual([
      ...[true, false, true],
    ]);
  });

  it('О89: помечена вложенная — у внешней ни её записей, ни помехи, ни тем', () => {
    const of = new DeedsStand();
    const pay = of.goal('Оплата');
    const refund = of.goal('Возврат', { goalId: pay });
    of.note(pay, 'Касса готова', at(8), { blocker: 'Нет кассира' });
    of.note(refund, 'Правила', at(9), { blocker: 'Юрист молчит' });
    of.mark(refund);
    const day = compose(of);
    for (const id of [pay, of.site, of.company]) {
      expect(enteredOf(of, day.get(id))).toEqual(['Касса готова']);
      expect(JSON.stringify(day.get(id))).not.toContain('Юрист');
    }
    expect(day.get(refund)?.made).toBe('none');
  });
});
