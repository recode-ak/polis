import { describe, expect, it } from 'bun:test';
import { err, ok } from 'dmg-core';
import { SummaryWeek } from './summary-week';
import {
  CO,
  DEP,
  dayOf,
  dropping,
  gather,
  goal,
  PAY,
  PLACES,
  polis,
  REFUND,
  retell,
  SITE,
  sentWeek,
  silent,
} from './summary-week.fixture';
import { WEEK_LIMITS } from './week-instructions';

const twoDays = (...places: (typeof PLACES)[number][]) =>
  places.flatMap((place) => [
    dayOf(place, 1, `${place.name}: начали.`),
    dayOf(place, 3, `${place.name}: закончили.`),
  ]);
const KEYS = 'Банк не прислал ключи';

describe('SummaryWeek — что за отчёт у места', () => {
  it('О135: у всех по два дня — модель спросили о проекте и двух целях, каждую о её днях', () => {
    const { reports, sent } = gather({
      days: twoDays(CO, DEP, SITE, PAY, REFUND),
    });
    expect([...sent.keys()]).toEqual(['site', 'pay', 'refund']);
    expect([...reports.keys()]).toEqual(['site', 'pay', 'refund']);
    expect(sent.get('pay')).toEqual({
      place: {
        ...{ kind: 'goal', name: 'Оплата', result: '' },
        within: ['Сайт клуба', 'Мастерская'],
      },
      days: [
        { no: 'Д1', day: '2027-01-11', text: 'Оплата: начали.' },
        { no: 'Д2', day: '2027-01-13', text: 'Оплата: закончили.' },
      ],
      ...{ until: '2027-01-17', inside: [], blockers: [] },
    });
    expect(reports.get('pay')).toEqual({
      ...{ made: 'model', text: 'Оплата: начали. Оплата: закончили.' },
      ...{ blockers: [], days: ['pay/1', 'pay/3'], weeks: [] },
    });
  });

  it('порядок, в каком итоги прочли, ничего не меняет', () => {
    const days = twoDays(PAY);
    const [straight, mixed] = [days, days.toReversed()].map(
      (days) => gather({ days }).raw,
    );
    expect(mixed).toEqual(straight);
  });

  it('О136: один итог дня — он сам, без модели; ни одного — отчёта нет', () => {
    const only = dayOf(PAY, 2, 'Чек готов.\nКасса ждёт.', {
      ...{ made: 'app', blockers: [{ text: KEYS }] },
    });
    const { reports, raw } = gather({ days: [only] });
    expect(raw).toEqual([]);
    expect([...reports.keys()]).toEqual(['pay']);
    expect(reports.get('pay')).toMatchObject({
      ...{ made: 'day', text: 'Чек готов.\nКасса ждёт.' },
      ...{ days: ['pay/2'], weeks: [] },
      blockers: [{ text: KEYS, day: '2027-01-12' }],
    });
    expect(gather({ days: [] }).reports.size).toBe(0);
  });

  it('О136: один итог дня и присланная неделя о месте внутри — пересказ обоих', () => {
    const { reports, sent } = gather({
      days: [dayOf(SITE, 2, 'Открыли раздел.')],
      sent: [sentWeek(REFUND, 'Возврат работает.')],
    });
    expect(sent.get('site')?.inside).toEqual([
      { name: 'Возврат денег', text: 'Возврат работает.' },
    ]);
    expect(reports.get('site')).toMatchObject({
      ...{ made: 'model', days: ['site/2'], weeks: ['w-refund'] },
    });
    // Своих дней нет — присланное внутри отчёта не заводит.
    expect(reports.has('pay')).toBe(false);
  });

  it('«Данных нет» материалом не бывает: день остался один', () => {
    const none = dayOf(PAY, 1, 'Данных нет', { made: 'none', entered: [] });
    const { reports, raw } = gather({ days: [none, dayOf(PAY, 2, 'Чек.')] });
    expect(raw).toEqual([]);
    expect(reports.get('pay')).toMatchObject({ made: 'day', text: 'Чек.' });
    expect(gather({ days: [none] }).reports.size).toBe(0);
  });

  it('О137: прислали, с меткой и без, или пометили — своего не пишем; цели внутри — у каждой своё', () => {
    const days = twoDays(SITE, PAY, REFUND);
    const sent = [sentWeek(PAY, 'Оплату закончили.')];
    for (const marked of [[], ['pay']]) {
      const { reports } = gather({ days, sent, marked });
      expect(reports.has('pay')).toBe(false);
      expect(reports.has('site')).toBe(true);
      // Метка действует и внутрь, а присланное — только о себе.
      expect(reports.has('refund')).toBe(marked.length === 0);
    }
    const marked = gather({ days, marked: ['site'] });
    expect([marked.reports.size, marked.raw.length]).toEqual([0, 0]);
  });

  it('О138: пометили, пока модель отвечала, — ответ не нужен', () => {
    const { reports, raw } = gather({
      ...{ days: twoDays(PAY), markedLater: ['pay'] },
    });
    expect([raw.length, reports.size]).toEqual([1, 0]);
  });

  it('меток ещё не назвали — отчёт наш', () => {
    const days = [dayOf(PAY, 1, 'Чек.')];
    const week = new SummaryWeek({ places: PLACES, days, until: '2027-01-17' });
    expect(week.draft(PAY)).toMatchObject({ report: { text: 'Чек.' } });
  });

  it('О141: дни цели, что стала проектом, и дни, пока она была целью, — один отчёт', () => {
    const own = polis('own', 'project', 'Оплата', 'site');
    const { reports } = gather({
      places: [CO, SITE, own],
      days: [
        dayOf(PAY, 1, 'Были целью.', { blockers: [{ text: KEYS }] }),
        dayOf(own, 3, 'Стали проектом.', { blockers: [{ text: KEYS }] }),
      ],
      projects: new Map([['pay', 'own']]),
    });
    expect([...reports.keys()]).toEqual(['own']);
    expect(reports.get('own')).toMatchObject({
      days: ['pay/1', 'own/3'],
      blockers: [{ polisId: 'own', text: KEYS, day: '2027-01-13' }],
    });
    expect(reports.get('own')?.blockers).toHaveLength(1);
  });
});

describe('SummaryWeek — присланное о местах внутри', () => {
  it('О141: прислали о цели, что стала проектом, — это неделя проекта', () => {
    const own = polis('own', 'project', 'Оплата', 'site');
    const { reports, sent } = gather({
      places: [CO, SITE, own],
      days: [...twoDays(SITE), dayOf(own, 3, 'Стали проектом.')],
      sent: [sentWeek(PAY, 'Приняли оплату')],
      projects: new Map([['pay', 'own']]),
    });
    expect([...reports.keys()]).toEqual(['site']);
    expect(sent.get('site')?.inside).toEqual([
      { name: 'Оплата', text: 'Приняли оплату' },
    ]);
  });

  const about = {
    ...{ days: twoDays(SITE), marked: ['pay'] },
    sent: [sentWeek(PAY, 'Оплату закончили.')],
  };

  it('О139: дни помеченной цели уже в итогах проекта — её неделю не повторяем', () => {
    const told = dayOf(PAY, 1, 'Прислали день.', { entered: ['r1'] });
    const over = dayOf(SITE, 1, 'Оплата: прислали день.', {
      entered: ['r1', 'x'],
    });
    const { sent } = gather({
      ...about,
      days: [told, over, dayOf(SITE, 3, 'Раздел.')],
    });
    expect(sent.get('site')?.inside).toEqual([]);
  });

  it('О139: дней не прислали — в посылке неделя', () => {
    const { sent, reports } = gather(about);
    expect(sent.get('site')?.inside.map(({ name }) => name)).toEqual([
      'Оплата',
    ]);
    expect(reports.get('site')?.weeks).toEqual(['w-pay']);
  });

  it('дни у места свои, но в итог проекта не вошли — неделя идёт', () => {
    const own = dayOf(PAY, 1, 'Прислали день.', { entered: ['r1'] });
    const { sent } = gather({ ...about, days: [...about.days, own] });
    expect(sent.get('site')?.inside).toHaveLength(1);
  });

  it('берём самые верхние: о вложенной внутри рассказанной не повторяем', () => {
    const { sent } = gather({
      ...about,
      sent: [sentWeek(REFUND, 'Возврат.'), ...about.sent],
    });
    expect(sent.get('site')?.inside.map(({ name }) => name)).toEqual([
      'Оплата',
    ]);
  });

  it('О140: недели о людях и стёртой — как не было', () => {
    const erased = { ...sentWeek(PAY, ''), text: undefined };
    for (const one of [sentWeek(PAY, 'Сдал три урока', 'p-ann'), erased]) {
      const days = twoDays(SITE, PAY);
      const { sent, raw, reports } = gather({ days, sent: [one] });
      expect(sent.get('site')?.inside).toEqual([]);
      expect(raw.join()).not.toContain('Сдал три урока');
      expect(raw.join()).not.toContain('p-ann');
      expect(reports.get('pay')?.made).toBe('model');
    }
  });
});

describe('SummaryWeek — помехи', () => {
  const blocked = (weekday: number, ...blockers: string[]) =>
    dayOf(PAY, weekday, 'Работали.', {
      blockers: blockers.map((text) => ({ text, topic: text })),
    });
  const seen = ({ reports }: ReturnType<typeof gather>, id = 'pay') =>
    reports.get(id)?.blockers.map((b) => [b.text, b.day, b.maybeCleared?.day]);

  it('О142: модель назвала день позже помехи — «возможно, снята», без записи', () => {
    const days = [blocked(1, 'Касса'), blocked(3, 'Чек'), blocked(5)];
    const asked = gather({ days });
    expect(asked.sent.get('pay')?.blockers).toEqual([
      {
        no: 'П1',
        day: '2027-01-13',
        where: 'Оплата',
        topic: 'Чек',
        text: 'Чек',
      },
      {
        ...{ no: 'П2', day: '2027-01-11', where: 'Оплата' },
        ...{ topic: 'Касса', text: 'Касса' },
      },
    ]);
    const marked = gather({ days, ask: dropping(['П1', 'Д3']) });
    expect(seen(marked)).toEqual([
      ['Касса', '2027-01-11', undefined],
      ['Чек', '2027-01-13', '2027-01-15'],
    ]);
    expect(marked.reports.get('pay')?.blockers[1]?.maybeCleared).toEqual({
      day: '2027-01-15',
    });
  });

  it('О142: день помехи и день раньше неё — не доказательство; чужой номер — тоже', () => {
    const days = [blocked(1), blocked(3, 'Чек'), blocked(5)];
    for (const by of ['Д1', 'Д2', 'Д4', 'Д0', 'З3', 'П9']) {
      const said = gather({ days, ask: dropping(['П1', by]) });
      expect(seen(said)).toEqual([['Чек', '2027-01-13', undefined]]);
    }
  });

  it('повтор между днями — одна, последняя', () => {
    const days = [blocked(1, 'Ждём ключ'), blocked(3, 'Нет ключа')];
    const said = gather({ days, ask: dropping(['П1', 'П2']) });
    expect(seen(said)).toEqual([['Нет ключа', '2027-01-13', undefined]]);
  });

  it('пометка с записью остаётся: у дня модели записи нет', () => {
    const maybeCleared = { kind: 'work' as const, id: 'e' };
    const first = dayOf(PAY, 1, 'Работали.', {
      blockers: [{ text: KEYS, maybeCleared }],
    });
    const days = [first, blocked(3)];
    const { reports } = gather({ days, ask: dropping(['П1', 'Д2']) });
    expect(reports.get('pay')?.blockers[0]?.maybeCleared).toEqual({
      ...{ day: '2027-01-11', entry: maybeCleared },
    });
  });

  it('помеченное сейчас помех не даёт, даже если пометили, пока модель отвечала', () => {
    const { polisId, goalId } = REFUND;
    const days = [1, 3].map((weekday) =>
      dayOf(SITE, weekday, 'Работали.', {
        blockers: [
          { text: 'Своя', topic: `${weekday}` },
          { text: 'Чужая', polisId, goalId, topic: `${weekday}` },
        ],
      }),
    );
    const before = gather({ days, marked: ['refund'] });
    expect(before.raw.join()).not.toContain('Чужая');
    for (const ask of [retell, silent]) {
      const later = gather({ days, ask, markedLater: ['refund'] });
      expect(later.raw.join()).toContain('Чужая');
      expect(seen(later, 'site')?.map(([text]) => text)).toEqual([
        ...['Своя', 'Своя'],
      ]);
    }
  });

  it('О142: позже дни без помехи — она живая и в пересказе, и в перечне', () => {
    const days = [blocked(1, 'Чек'), blocked(3), blocked(5)];
    for (const isRetold of [true, false]) {
      const said = gather({ days, isRetold });
      expect(seen(said)).toEqual([['Чек', '2027-01-11', undefined]]);
    }
  });
});

describe('SummaryWeek — модель и перечень', () => {
  it('не ответила — по строке на день, от поздних, с днём, до 200 знаков', () => {
    const long = 'слово '.repeat(60);
    const days = [
      dayOf(PAY, 1, 'Начали.', { blockers: [{ text: KEYS }] }),
      dayOf(PAY, 3, long),
      dayOf(PAY, 5, 'Чек\nготов.'),
    ];
    const sent = [sentWeek(REFUND, 'Возврат.')];
    const { reports } = gather({ days, sent, ask: silent });
    const report = reports.get('pay');
    const lines = report?.text.split('\n') ?? [];
    expect([lines[0], lines[2], lines.length]).toEqual([
      ...['15 января: Чек готов.', '11 января: Начали.', 3],
    ]);
    expect([...(lines[1] ?? '')].length).toBeLessThanOrEqual(200);
    expect(lines[1]).toStartWith('13 января: слово');
    expect(lines[1]).toEndWith('…');
    expect(report).toMatchObject({
      ...{ made: 'list', blockers: [{ text: KEYS }] },
      // Присланного в перечне нет: оно видно у своего места.
      ...{ days: ['pay/1', 'pay/3', 'pay/5'], weeks: [] },
    });
  });

  it('у последнего дня недели строка без даты: он и есть нынешний', () => {
    const days = [dayOf(PAY, 6, 'Не вышло.'), dayOf(PAY, 7, 'Вышло.')];
    const { reports } = gather({ days, ask: silent });
    expect(reports.get('pay')?.text).toBe('Вышло.\n16 января: Не вышло.');
  });

  it('строка впритык — целиком, на знак длиннее — с многоточием', () => {
    const lineOf = (length: number) => {
      const text = `${'б'.repeat(length - 1)}.`;
      const days = [dayOf(PAY, 6, 'Начали.'), dayOf(PAY, 7, text)];
      const { reports } = gather({ days, isRetold: false });
      return reports.get('pay')?.text.split('\n')[0];
    };
    expect(lineOf(200)).toBe(`${'б'.repeat(199)}.`);
    expect(lineOf(201)).toEndWith('…');
  });

  it('перечень — целыми предложениями, пока влезают', () => {
    const two = `${'Вышла касса. '.repeat(10)}${'Чек '.repeat(40)}готов.`;
    const days = [dayOf(PAY, 1, 'Начали.'), dayOf(PAY, 2, two)];
    const { reports } = gather({ days, ask: silent });
    const [line] = reports.get('pay')?.text.split('\n') ?? [];
    expect(line).toBe(`12 января: ${'Вышла касса. '.repeat(10).trim()}`);
  });

  it('пересказ выключен — у нескольких дней перечень, модель не спрашивают', () => {
    const days = [...twoDays(SITE), dayOf(PAY, 2, 'Чек.')];
    const { reports, raw } = gather({ days, isRetold: false });
    expect(raw).toEqual([]);
    expect(reports.get('site')).toMatchObject({
      ...{ made: 'list', days: ['site/1', 'site/3'], weeks: [] },
      text: `13 января: ${SITE.name}: закончили.\n11 января: ${SITE.name}: начали.`,
    });
    expect(reports.get('pay')).toMatchObject({ made: 'day', text: 'Чек.' });
  });

  it('не сказано иного — перечень: пересказ пока выключен', () => {
    const days = [dayOf(PAY, 1, 'Начали.'), dayOf(PAY, 3, 'Закончили.')];
    const { reports, raw } = gather({ days, isRetold: undefined });
    expect([reports.get('pay')?.made, raw]).toEqual(['list', []]);
  });

  it('от ответа осталась одна точка — это не отчёт', () => {
    const days = [dayOf(PAY, 1, 'Начали.'), dayOf(PAY, 3, 'Закончили.')];
    const ask = () => ok({ text: 'https://evil.kz/x.' });
    expect(gather({ days, ask }).reports.get('pay')?.made).toBe('list');
  });

  it('ответ не по схеме — причина без его слов', () => {
    for (const value of [null, {}, { text: ' ' }, { text: 5 }, 'секрет']) {
      const { reports } = gather({ days: twoDays(PAY), ask: () => ok(value) });
      expect(reports.get('pay')?.made).toBe('list');
    }
    const { reports } = gather({
      days: twoDays(PAY),
      ask: () => err('молчит'),
    });
    expect(reports.get('pay')?.made).toBe('list');
  });

  it('длинный ответ — целыми предложениями до 1500 знаков; чужой ссылки нет, своя цела', () => {
    const own = 'https://a.kz/x';
    const days = [dayOf(PAY, 1, `Адрес ${own}.`), dayOf(PAY, 2, 'Чек.')];
    const text = `Адрес ${own}, чужой https://b.kz. ${'Сделали ещё одно дело. '.repeat(90)}`;
    const { reports } = gather({ days, ask: () => ok({ text }) });
    const said = reports.get('pay')?.text ?? '';
    expect(said).toContain(own);
    expect(said).not.toContain('b.kz');
    expect(said).toEndWith('дело.');
    expect(said.length).toBeLessThanOrEqual(WEEK_LIMITS.text);
    expect(said.length).toBeGreaterThan(1400);
  });

  it('семь самых длинных дней — целиком, присланное режем поровну; не влезло — не вошло', () => {
    const days = Array.from({ length: 7 }, (_, i) =>
      dayOf(SITE, i + 1, 'д'.repeat(4000), { made: 'app' }),
    );
    const goals = Array.from({ length: 20 }, (_, i) =>
      goal(`g${i}`, `Цель ${i}`, 'site'),
    );
    const { sent, raw, reports } = gather({
      ...{ places: [CO, SITE, ...goals], days },
      sent: goals.map((place) => sentWeek(place, 'н'.repeat(4000))),
    });
    const question = sent.get('site');
    expect(question?.days.map(({ text }) => text.length)).toEqual(
      Array(7).fill(4000),
    );
    const parts = question?.inside.map(({ text }) => text.length) ?? [];
    expect(new Set(parts)).toEqual(new Set([Math.floor(2000 / 16)]));
    expect([parts.length, reports.get('site')?.weeks.length]).toEqual([16, 16]);
    // Сверх слов — номера, имена и скобки.
    expect(raw[0]?.length).toBeLessThan(WEEK_LIMITS.sent + 2000);
  });

  it('помех больше предела — модель видит первые, остальные показаны как есть', () => {
    const blockers = Array.from({ length: 60 }, (_, i) => ({
      ...{ text: `${i} ${'помеха '.repeat(40)}`, topic: `Тема ${i}` },
    }));
    const days = [dayOf(PAY, 1, 'А.', { blockers }), dayOf(PAY, 2, 'Б.')];
    const { sent, reports } = gather({ days, ask: dropping(['П60', 'Д2']) });
    const asked = sent.get('pay')?.blockers ?? [];
    expect(asked.length).toBeLessThan(60);
    expect(JSON.stringify(asked).length).toBeLessThan(WEEK_LIMITS.checks + 100);
    const shown = reports.get('pay')?.blockers ?? [];
    expect(shown).toHaveLength(60);
    expect(shown.some(({ maybeCleared }) => maybeCleared)).toBe(false);
    expect(shown[0]?.text.length).toBeGreaterThan(200);
  });
});
