import { describe, expect, it } from 'bun:test';
import { ok } from 'dmg-core';
import { SummaryDay } from './summary-day';
import {
  ANN,
  always,
  BORIS,
  clock,
  compose,
  FLOW,
  goal,
  HARD_PLACES,
  HARD_RECORDS,
  LONG,
  PLACES,
  polis,
  RECORDS,
  REFUND,
  retell,
  type Sent,
  STAFF,
  silent,
  VERA,
  work,
} from './summary-day.fixture';
import { SUMMARY_LIMITS } from './summary-instructions';
import type { DayRecord } from './summary-place';

const BANK = 'Банк не прислал боевые ключи';
/** Образец чека получили: по той же теме записано позже. */
const RECEIPT = 'Нет образца чека';
const ids = (entered: readonly { readonly id: string }[] = []) =>
  entered.map(({ id }) => id).toSorted();
const only = (...names: string[]) =>
  RECORDS.filter(({ id }) => names.includes(id));

describe('SummaryDay — снизу вверх', () => {
  it('О40: запись вложенной цели вошла во всё над ней, у тихого места итога нет', () => {
    const { summaries, isComplete } = compose(PLACES, RECORDS);
    expect(isComplete).toBe(true);
    expect([...summaries.keys()].toSorted()).toEqual(
      ['co', 'dep', 'flow', 'pay', 'refund', 'site', 'texts'].toSorted(),
    );
    for (const id of ['refund', 'pay', 'site', 'co']) {
      expect(ids(summaries.get(id)?.entered)).toContain('t1');
    }
    expect(summaries.get('co')?.people).toEqual([]);
    expect(summaries.get('co')?.blockers.map(({ text }) => text)).toEqual([
      BANK,
      RECEIPT,
    ]);
  });

  it('порядок, в каком записи прочли, ничего не меняет', () => {
    const [straight, mixed] = [RECORDS, RECORDS.toReversed()].map((records) => [
      ...compose(PLACES, records).summaries,
    ]);
    expect(mixed).toEqual(straight);
  });

  it('О41: записей нет — нет и итогов', () => {
    const { summaries, raw, isComplete } = compose(PLACES, []);
    expect([summaries.size, raw.length, isComplete]).toEqual([0, 0, true]);
  });

  it('О42: одна короткая запись — итог она сама, и у всех над ней', () => {
    const { summaries, raw } = compose(PLACES, only('t1'));
    expect(raw).toEqual([]);
    const itself = {
      text: 'Правила готовы',
      made: 'record' as const,
      blockers: [],
      entered: [{ kind: 'task' as const, id: 't1' }],
    };
    expect(summaries.get('refund')).toEqual({
      ...itself,
      people: [{ personId: ANN }],
    });
    expect(summaries.get('site')).toEqual({
      ...itself,
      people: [{ personId: ANN }],
    });
    expect(summaries.get('co')).toEqual({ ...itself, people: [] });
  });

  it('О63: единственный итог ниже идёт вверх с тем же текстом и тем, чем составлен', () => {
    for (const [giveUp, made] of [
      [false, 'model'],
      [true, 'list'],
    ] as const) {
      const said = giveUp ? silent : retell;
      const day = compose(PLACES, only('w1', 'w2'), said, { giveUp });
      const [pay, site, co] = ['pay', 'site', 'co'].map((id) =>
        day.summaries.get(id),
      );
      expect([pay?.made, site?.made, co?.made]).toEqual([made, made, made]);
      expect([site?.text, co?.text]).toEqual([pay?.text, pay?.text] as never);
    }
  });

  it('О62: внешняя цель стала полисом — запись вложенной входит в его итог', () => {
    const tree = [
      polis('co', 'company', 'Мастерская'),
      polis('own', 'project', 'Прежде цель', 'co'),
      // Стоит ещё в прежнем полисе, а внешняя у неё — уже полис.
      goal('in', 'Вложенная', 'site', 'own'),
    ];
    const one = work('w', tree[2] ?? REFUND, 1, { text: 'Сделали' });
    const { summaries } = compose(tree, [one]);
    expect(ids(summaries.get('own')?.entered)).toEqual(['w']);
  });
});

describe('SummaryDay — черновики уровня', () => {
  it('строит, пока не набралось вопросов; готовые по пути — вместе с ними', () => {
    const places = Array.from({ length: 6 }, (_, i) =>
      goal(`g${i}`, `Цель ${i}`, 'site'),
    );
    const day = new SummaryDay(
      places,
      places.flatMap((place, i) =>
        // О второй цели одна запись: модель не нужна.
        [1, 2]
          .slice(0, i === 1 ? 1 : 2)
          .map((at) => work(`${i}-${at}`, place, at, { text: 'Сделали' })),
      ),
      'Asia/Oral',
    );
    const names = (atOnce: number) =>
      day.drafts(places, atOnce).map(({ place }) => place.name);
    expect(names(2)).toEqual(['Цель 0', 'Цель 1', 'Цель 2']);
    day.wait(places[0] ?? REFUND);
    expect(names(2)).toEqual(['Цель 1', 'Цель 2', 'Цель 3']);
    expect(names(9)).toHaveLength(5);
  });
});

describe('SummaryDay — рассказало приложение', () => {
  it('О43: его текст и строки о людях — итог; модель о потоке не спрашивали', () => {
    const { summaries, raw } = compose(PLACES, RECORDS);
    expect(summaries.get('flow')).toEqual({
      ...{ text: 'Прошли урок 3', made: 'app', alone: true, blockers: [] },
      people: [{ personId: BORIS, text: 'Сдал работу' }],
      entered: [
        { kind: 'report', id: 's1' },
        { kind: 'report', id: 's2' },
      ],
    });
    expect(summaries.has('flow-goal')).toBe(false);
    // Выше текст рассказа идёт, а о людях — ничего: ни строк, ни отчётов.
    expect(raw.some((text) => text.includes('Прошли урок 3'))).toBe(true);
    expect(raw.some((text) => text.includes('Сдал работу'))).toBe(false);
    expect(ids(summaries.get('co')?.entered)).not.toContain('w4');
  });

  it('О43: строк о людях из рассказа нет и в посылке об отделе, где люди видны', () => {
    const dep = polis('dep', 'department', 'Набор', 'co');
    const flow = { ...FLOW, parentId: 'dep' };
    const told = {
      ...work('s1', flow, clock(9), { app: 'school', text: 'Прошли урок 3' }),
      people: [{ personId: BORIS, text: 'Сдал работу' }],
    };
    const near = work('d1', dep, clock(8), { personId: ANN, text: 'Набрали' });
    const { sent } = compose([dep, flow], [told, near]);
    expect(sent.get('dep')?.records.map(({ who }) => who)).toEqual([['Ч1']]);
    expect(sent.get('dep')?.inside).toEqual([
      { name: 'Поток 7', text: 'Прошли урок 3', people: [] },
    ]);
  });

  it('О44: общего отчёта нет — отчёты о людях не вошли и модели не ушли', () => {
    const late = RECORDS.filter(({ id }) => id !== 's1');
    const { summaries, raw } = compose(PLACES, late);
    expect(ids(summaries.get('co')?.entered)).not.toContain('s2');
    expect(ids(summaries.get('flow')?.entered)).toEqual(['w4']);
    expect(raw.some((text) => text.includes('Сдал работу'))).toBe(false);
  });

  it('О56, О57: проект под рассказом собран, помеха человека видна, запись — нет', () => {
    const tree = [
      polis('co', 'company', 'Школа'),
      polis('dep', 'department', 'Набор', 'co'),
      goal('dep-goal', 'Анкеты', 'dep'),
      polis('pro', 'project', 'Сайт', 'dep'),
    ];
    const [, dep, anketa, pro] = tree;
    if (!dep || !anketa || !pro) throw new Error('нет мест');
    const { summaries } = compose(tree, [
      { ...work('g', dep, 2, { app: 'school', text: 'Набрали' }) },
      work('x', anketa, 1, { text: 'Анкета', blocker: 'Сервер упал' }),
      work('y', pro, 1, { text: 'Вход' }),
      work('z', pro, 1, { text: 'Выход' }),
    ]);
    expect(summaries.has('dep-goal')).toBe(false);
    expect(summaries.get('pro')?.made).toBe('model');
    expect(ids(summaries.get('dep')?.entered)).toEqual(['g']);
    expect(ids(summaries.get('co')?.entered)).toEqual(['g', 'y', 'z']);
    for (const id of ['dep', 'co']) {
      const blockers = summaries.get(id)?.blockers.map(({ text }) => text);
      expect(blockers).toEqual(['Сервер упал']);
    }
  });

  it('два общих отчёта — подряд, человек — одной строкой', () => {
    const twice = RECORDS.flatMap((r) =>
      r.id === 's1' ? [r, { ...r, id: 's3', text: 'Прошли урок 4' }] : [r],
    );
    const flow = compose(PLACES, twice).summaries.get('flow');
    expect(flow?.text).toBe('Прошли урок 3\n\nПрошли урок 4');
    expect(flow?.people).toEqual([
      { personId: BORIS, text: 'Сдал работу; Сдал работу' },
    ]);
  });

  it('отчёт пришёл или стёрт между проходами — ничего не входит дважды', () => {
    const without = RECORDS.filter(({ id }) => id !== 's1');
    for (const [before, after] of [
      [without, RECORDS],
      [RECORDS, without],
    ] as const) {
      const first = compose(PLACES, before, silent);
      const { summaries } = compose(PLACES, after, retell, {
        ready: first.summaries,
      });
      const entered = ids(summaries.get('co')?.entered);
      expect(entered).toEqual([...new Set(entered)]);
      expect(summaries.has('flow-goal')).toBe(before === without);
    }
  });
});

describe('SummaryDay — модель молчит', () => {
  it('О45: ждут место и всё над ним, соседи готовы; потом собирают только их', () => {
    const first = compose(PLACES, RECORDS, (sent) =>
      sent.place.name === 'Оплата' ? silent(sent) : retell(sent),
    );
    expect(first.isComplete).toBe(false);
    expect([...first.reasons]).toEqual([['pay', 'нет ответа']]);
    const has = (id: string) => first.summaries.has(id);
    expect(['site', 'co', 'dep', 'flow'].map(has)).toEqual([
      ...[false, false, true, true],
    ]);

    const next = compose(PLACES, RECORDS, retell, { ready: first.summaries });
    expect([...next.sent.keys()].toSorted()).toEqual(['co', 'pay', 'site']);
    expect(next.isComplete).toBe(true);
    expect(next.summaries.get('dep')).toBe(first.summaries.get('dep') as never);
  });

  it('О45: ждать больше нельзя — перечень, помехи и вошедшие на месте', () => {
    const { summaries, isComplete } = compose(PLACES, RECORDS, silent, {
      giveUp: true,
    });
    expect(isComplete).toBe(true);
    const site = summaries.get('site');
    expect(site?.made).toBe('list');
    expect(site?.text.split('\n')[0]).toStartWith('Оплата: Взнос можно');
    expect(ids(site?.entered)).toEqual(['r1', 't1', 'w1', 'w2', 'w3']);
    expect(site?.blockers.map(({ text }) => text)).toEqual([BANK, RECEIPT]);
  });

  it('в перечне десять строк, остальные — числом', () => {
    const many = Array.from({ length: 13 }, (_, i) =>
      work(`w${i}`, FLOW, i, { text: `Дело ${i}` }),
    );
    const flow = compose(PLACES, many, silent, { giveUp: true });
    const lines = flow.summaries.get('flow')?.text.split('\n') ?? [];
    expect(lines).toHaveLength(SUMMARY_LIMITS.list + 1);
    expect(lines.at(-1)).toBe('И ещё 3');
  });

  it('ответ не по схеме — не итог, а причина без его слов', () => {
    const good = { text: 'Сделали', people: [] };
    const [text, people] = ['не по схеме: text', 'не по схеме: people'];
    for (const [said, reason] of [
      ...[null, 'слово', {}, { ...good, text: ' ' }].map((s) => [s, text]),
      [{ ...good, people: 'нет' }, people],
    ]) {
      const day = compose(PLACES, only('r2'), always(said));
      expect([...day.reasons]).toEqual([['dep', reason as string]]);
      expect(day.summaries.size).toBe(0);
    }
  });
});

describe('SummaryDay — что уходит модели', () => {
  it('ни имён, ни id людей; что над местом, время по поясу, записи по порядку', () => {
    const result = 'Взнос можно заплатить картой';
    const places = PLACES.map((p) =>
      p.goalId === 'pay' ? { ...p, result } : p,
    );
    const { sent, raw } = compose(places, RECORDS, retell, {
      timeZone: 'Asia/Tokyo',
    });
    for (const text of raw) expect(text).not.toMatch(/p-(ann|boris|vera)/);
    const pay = sent.get('pay');
    expect(pay?.place).toEqual({
      ...{ kind: 'goal', name: 'Оплата', result, peopleLimit: 150 },
      within: ['Сайт клуба', 'Мастерская'],
    } as never);
    expect(pay?.records.map(({ no, at, who }) => [no, at, who])).toEqual([
      ['З1', '2027-01-11 15:00', ['Ч1']],
      ['З2', '2027-01-11 17:00', ['Ч2']],
      ['З3', '2027-01-11 18:00', ['Ч2']],
    ]);
    // Запись вложенной цели — под номером вслед за своими.
    expect(pay?.later.map(({ no, text }) => [no, text])).toEqual([
      ['З4', 'Правила готовы'],
    ]);
    expect(sent.get('co')?.place.peopleLimit).toBe(0);
  });

  it('О50: чужой человек отброшен, чужая ссылка вырезана, своя с точкой цела', () => {
    const link = 'https://a.kz/x';
    const one = work('a', FLOW, 1, {
      ...{ personId: VERA, text: `Вот ${link} ${LONG}` },
    });
    const said = {
      text: `Ч1 сделал (${link}). См. http://b.kz/y, всё`,
      people: [
        { who: 'Ч7', text: 'Чужой' },
        { who: 'Ч1', text: 'Свой' },
        { who: 'Ч1', text: 'Второй раз' },
      ],
    };
    const { summaries } = compose(PLACES, [one], always(said));
    expect(summaries.get('flow')).toMatchObject({
      text: `исполнитель сделал (${link}). См. , всё`,
      people: [{ personId: VERA, text: 'Свой' }],
    });
  });

  it('О71: длинный ответ режется по предложению, на крайний случай — по слову', () => {
    const said = (text: string, line: string) => {
      const answer = always({ text, people: [{ who: 'Ч1', text: line }] });
      const pay = compose(PLACES, only('w1', 'w2'), answer).summaries.get(
        'pay',
      );
      return [pay?.text, pay?.people[0]?.text];
    };
    const phrase = 'Проверили выпуск 2.1 и отдали его людям. ';
    expect(said(phrase.repeat(20), phrase.repeat(9))).toEqual([
      phrase.repeat(14).trim(),
      phrase.repeat(4).trim(),
    ]);
    const [, word = ''] = said('Да', `Собрали ${'длинное '.repeat(40)}`);
    expect(word).toEndWith(' длинное…');
    expect(word.length).toBeLessThanOrEqual(200);
  });

  it('огромный день: посылка в пределе, не поместившееся не вошло', () => {
    const text = 'слово '.repeat(300);
    const many = Array.from({ length: 400 }, (_, i) =>
      work(`w${i}`, FLOW, i, {
        ...{ text, topic: `т${i}` },
        blocker: `${i} ${text}`,
      }),
    );
    const { summaries, raw } = compose(PLACES, many);
    const entered = summaries.get('flow')?.entered.length ?? 0;
    expect(entered).toBe(SUMMARY_LIMITS.sent / SUMMARY_LIMITS.least);
    // Сверх слов — номер, время, тема и скобки: до 70 знаков на запись.
    const { sent, checks } = SUMMARY_LIMITS;
    const [question = ''] = raw;
    expect(question.length).toBeLessThan(sent + 2 * checks + entered * 70);
    // Непроверенная помеха не теряется.
    expect(summaries.get('flow')?.blockers).toHaveLength(400);
  });

  it('поздние записи изнутри важнее ранних', () => {
    const many: DayRecord[] = Array.from({ length: 200 }, (_, i) =>
      work(`w${i}`, REFUND, i, { text: `${i} ${'слово '.repeat(40)}` }),
    );
    const { sent } = compose(PLACES, [
      ...many,
      ...[1, 2].map((i) => work(`p${i}`, { ...FLOW }, i, { text: 'Своё' })),
    ]);
    const later = sent.get('co')?.later ?? [];
    expect(later.length).toBeLessThan(200);
    expect(later.at(-1)?.text).toStartWith('199 ');
  });

  it('поздние поместились не все — номер ведёт к той записи, что показана', () => {
    const many = Array.from({ length: 200 }, (_, i) =>
      work(`w${i}`, REFUND, i, {
        text: `${i} ${'слово '.repeat(40)}`,
        blocker: i === 0 ? 'Нет ключей' : undefined,
      }),
    );
    const own = [1, 2].map((i) => work(`p${i}`, FLOW, i, { text: 'Своё' }));
    const { summaries } = compose(PLACES, [...many, ...own], (sent) => {
      const by = sent.later.at(-1)?.no;
      const drop = sent.place.name === 'Мастерская' && [{ blocker: 'П1', by }];
      return ok({ text: 'Сделали', people: [], drop: drop || [] });
    });
    const [blocker] = summaries.get('co')?.blockers ?? [];
    expect(blocker?.maybeCleared).toEqual({ kind: 'work', id: 'w199' });
  });
});

describe('SummaryDay — помехи', () => {
  it('помехи разных тем — свои; снятая темой — последней; модели — отдельным полем', () => {
    const second = work('w5', { polisId: 'site', goalId: 'pay' }, clock(15), {
      ...{ topic: 'Договор', text: 'Вычитали', blocker: 'Нет подписи' },
    });
    const { summaries, raw } = compose(PLACES, [...RECORDS, second]);
    const co = summaries.get('co')?.blockers.map(({ text }) => text);
    expect(co).toEqual(['Нет подписи', BANK, RECEIPT]);
    for (const text of raw) {
      const { blockers, ...rest } = JSON.parse(text);
      expect(JSON.stringify(rest)).not.toMatch(/Банк не прислал|Нет подписи/);
      expect(blockers).toBeArray();
    }
  });

  it('О67, О78: снятая — после живых, со ссылкой на запись, и у компании тоже', () => {
    const { summaries } = compose(HARD_PLACES, HARD_RECORDS, (sent) => {
      const no = (word: RegExp) =>
        [...sent.records, ...sent.later].find((r) => word.test(r.text))?.no;
      const blocker = (word: RegExp) =>
        sent.blockers.find((b) => word.test(b.text))?.no;
      const drop = [
        { blocker: blocker(/выпуск корзину/), by: no(/^Согласие/) },
        { blocker: blocker(/скидках/), by: no(/праздничных/) },
        { blocker: blocker(/платить картой/), by: blocker(/Приём карт/) },
      ];
      return retell(sent).ok
        ? { ok: true, value: { text: 'Сделали', people: [], drop } }
        : silent(sent);
    });
    const co = summaries.get('co')?.blockers ?? [];
    expect(co.map(({ topic }) => topic)).toEqual([
      ...['Выпуск кабинета', 'Приём денег', 'Печать заказа'],
      ...['Письмо о скидках', 'Корзина'],
    ]);
    expect(co.map(({ maybeCleared }) => maybeCleared?.id)).toEqual([
      ...[undefined, undefined, undefined, 'h8', 'h4'],
    ]);
    expect(co.at(-1)?.maybeCleared).toEqual({ kind: 'work', id: 'h4' });
  });

  it('О91: поздняя запись той же темы не о помехе — та видна и выше, с пометкой', () => {
    const day = [
      ...HARD_RECORDS,
      work('h9', STAFF, clock(6), {
        ...{ personId: BORIS, topic: 'Доступ', text: 'Решили, чей кабинет' },
        blocker: 'Кабинет не открыть, пока не вышла витрина',
      }),
      work('h10', STAFF, clock(8), {
        ...{ personId: BORIS, topic: 'Доступ', text: 'Телефоны видны смене' },
      }),
    ];
    const seen = (drop: (sent: Sent) => unknown[]) => {
      const { summaries, sent } = compose(HARD_PLACES, day, (sent) =>
        ok({ text: 'Сделали', people: [], drop: drop(sent) }),
      );
      const of = (id: string) => summaries.get(id)?.blockers ?? [];
      expect(sent.get('staff')?.blockers.at(-1)?.text).toMatch(/витрина/);
      return ['staff', 'shop', 'co'].map((id) => {
        const last = of(id).at(-1);
        expect(of(id).filter((b) => b.maybeCleared)).toHaveLength(1);
        return [last?.topic, last?.maybeCleared?.id];
      });
    };
    const all = (by: string) => ['', '', ''].map(() => ['Доступ', by]);
    expect(seen(() => [])).toEqual(all('h10'));
    // Модель назвала другую запись — верим ей: она читала смысл.
    const drop = ({ place, blockers, records }: Sent) => {
      const blocker = blockers.find((b) => /витрина/.test(b.text))?.no;
      const by = records.find((r) => /Вход/.test(r.text))?.no;
      return place.name === 'Кабинет пекаря' ? [{ blocker, by }] : [];
    };
    expect(seen(drop)).toEqual(all('h6'));
  });

  it('О69, О76: запись соседнего дела не помечает ни у проекта, ни у компании', () => {
    // Под рассказом приложения модель не зовут: судит уровень выше.
    const told = work('app', { polisId: 'shop', goalId: 'order' }, 1, {
      ...{ app: 'school', text: 'Рассказ приложения' },
    });
    const marked = (word: RegExp) => {
      const day = compose(HARD_PLACES, [...HARD_RECORDS, told], (sent) => {
        const blocker = sent.blockers.find((b) => word.test(b.text))?.no;
        const by = sent.later.find((r) => /^Согласие/.test(r.text))?.no;
        const drop = [{ blocker, by }];
        return { ok: true, value: { text: 'Сделали', people: [], drop } };
      });
      return ['shop', 'co'].map((id) => {
        const { blockers = [] } = day.summaries.get(id) ?? {};
        const found = blockers.find((b) => word.test(b.text));
        return found && (found.maybeCleared?.id ?? 'живая');
      });
    };
    expect(marked(/выпуск корзину/)).toEqual(['h4', 'h4']);
    expect(marked(/выпуск кабинет/)).toEqual(['живая', 'живая']);
  });
});
