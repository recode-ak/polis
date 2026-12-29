import { strict as assert } from 'node:assert';
import {
  type Ask,
  composeDay,
  type DayRecord,
  LIMITS,
  missedAt,
  type Place,
  sentTo,
  shownBlockers,
} from './compose';
import { hard, traps } from './hard';
import { type Call, fakeModel } from './model';
import { sample } from './sample';
import {
  dayOfWindow,
  lastBoundary,
  momentOf,
  momentOfReport,
  nextBoundary,
} from './window';

// Проверка устройства на выдуманных записях: `bun check.ts`.

const HOUR = 3_600_000;
const BANK = {
  ...{ placeId: 'pay', topic: 'Оплата картой', at: Date.UTC(2027, 0, 11, 6) },
  text: 'Банк не прислал боевые ключи',
};
const iso = (at: number) => new Date(at).toISOString().slice(0, 16);
const { places, records } = sample;
const calls: Call[] = [];
const ask = fakeModel((call) => calls.push(call));
const at = (summaries: Awaited<ReturnType<typeof composeDay>>['summaries']) =>
  new Map(summaries.map((s) => [s.place.id, s]));

type Sent = {
  readonly place: { readonly within: readonly string[] };
  readonly records: readonly { readonly no: string; readonly at: string }[];
  readonly blockers: readonly { readonly no: string; readonly text: string }[];
  readonly later: readonly { readonly no: string; readonly text: string }[];
};

/** Ответы, каких ждём от модели на трудный день; номера ищет по словам. */
const careful: Ask = async (_, sent, { id }) => {
  const { blockers, records, later } = JSON.parse(sent) as Sent & {
    readonly records: readonly { readonly text: string }[];
  };
  const no = (
    list: readonly { readonly no?: string; readonly text: string }[],
    word: RegExp,
  ) => list.find(({ text }) => word.test(text))?.no;
  const released = no([...records, ...later], /^Согласие получили/);
  const drop = [
    { blocker: no(blockers, /выпуск корзину/), by: released },
    { blocker: no(blockers, /платить картой/), by: no(blockers, /Приём карт/) },
  ].filter(({ blocker, by }) => blocker && by);
  const text = {
    order:
      'Корзина витрины открыта всем покупателям. Оплата картой готова, покупателям ещё не отдана.',
    staff:
      'Кабинет пекаря ведёт «Смена», владеет им пекарня. Телефоны покупателей видят пекари смены и доставка «Колесо». Вход в кабинет готов, расписание не начато.',
    mail: 'Написали письмо об открытии корзины, ещё не разослали.',
    shop: 'Корзина витрины открыта покупателям, оплата картой ещё не отдана. Телефоны покупателей видят пекари и доставка.',
    co: 'Корзина витрины открыта покупателям, письмо об этом написано. Телефоны покупателей видят пекари и доставка.',
  }[id];
  return { ok: true, value: { text, people: [], drop } };
};
const CARELESS =
  'Витрина 2.14.3: корзина ещё не выпущена. Покупатели платят картой. «Смена» владеет кабинетом. Заказы печатают на кухне. Итоги расходятся. Работа не начата.';

const cases: Record<string, () => unknown> = {
  'граница: 5:00 Уральска — полночь UTC, день вчерашний'() {
    const time = { hour: 5, timeZone: 'Asia/Oral' };
    const to = nextBoundary(Date.UTC(2027, 0, 11, 9), time);
    assert.equal(iso(to), '2027-01-12T00:00');
    assert.equal(dayOfWindow(to, time), '2027-01-11');
    assert.equal(lastBoundary(to, time), to);
    assert.equal(nextBoundary(to, time) - to, 24 * HOUR);
  },
  'смена времени: сутки 23 и 25 часов, без дыр'() {
    const time = { hour: 5, timeZone: 'Europe/Berlin' };
    const lengths = ['2027-03-27', '2027-10-30'].map((day) => {
      const from = momentOf(day, 5, time.timeZone);
      return (nextBoundary(from, time) - from) / HOUR;
    });
    assert.deepEqual(lengths, [23, 25]);
  },
  'часа нет или он дважды — граница одна'() {
    const time = { hour: 2, timeZone: 'Europe/Berlin' };
    const spring = nextBoundary(Date.UTC(2027, 2, 27, 12), time);
    assert.equal(iso(spring), '2027-03-28T01:00');
    assert.equal(iso(nextBoundary(spring, time)), '2027-03-29T00:00');
    const autumn = nextBoundary(Date.UTC(2027, 9, 30, 12), time);
    assert.equal(iso(autumn), '2027-10-31T00:00');
    assert.equal(iso(nextBoundary(autumn, time)), '2027-11-01T01:00');
  },
  'час сменили — промежуток короче, встык'() {
    const zone = 'Asia/Oral';
    const upTo = momentOf('2027-01-12', 5, zone);
    const next = { hour: 19, timeZone: zone };
    const to = nextBoundary(upTo, next);
    assert.equal((to - upTo) / HOUR, 14);
    assert.equal(dayOfWindow(to, next), '2027-01-12');
  },
  'отчёт за вчера, записанный ночью, — во вчерашнем'() {
    const zone = 'Asia/Oral';
    const night = momentOf('2027-01-12', 0, zone) + HOUR / 2;
    const moment = momentOfReport('2027-01-11', night, zone);
    assert.equal(moment, momentOf('2027-01-12', 0, zone) - 1);
  },
  async 'дерево: снизу вверх, пустое место без итога'() {
    const { summaries, waiting } = await composeDay(places, records, ask);
    const got = at(summaries);
    assert.deepEqual(waiting, []);
    assert.equal(got.has('quiet'), false);
    assert.equal(got.get('refund')?.made, 'record');
    assert.equal(got.get('pay')?.made, 'model');
    // Вложенная цель вошла во внешнюю, та — в проект и компанию.
    for (const id of ['pay', 'site', 'co'])
      assert.ok(got.get(id)?.entered.includes('t1'), id);
    assert.deepEqual(got.get('co')?.people, []);
  },
  async 'помеха доходит до компании, снятая — нет'() {
    const { summaries } = await composeDay(places, records, ask);
    assert.deepEqual(at(summaries).get('co')?.blockers, [BANK]);
  },
  async 'две помехи одной цели доходят до компании, модели — отдельным полем'() {
    const sent: string[] = [];
    const second: DayRecord = {
      ...{
        id: 'w5',
        kind: 'work',
        placeId: 'pay',
        at: Date.UTC(2027, 0, 11, 15),
      },
      ...{ topic: 'Договор', text: 'Договор вычитан', blocker: 'Нет подписи' },
    };
    const all = [...records, second];
    const { summaries } = await composeDay(places, all, (i, text, place) => {
      sent.push(text);
      return ask(i, text, place);
    });
    const told = at(summaries)
      .get('co')
      ?.blockers.map(({ text }) => text);
    assert.deepEqual(told, ['Нет подписи', BANK.text]);
    for (const text of sent) {
      const { blockers, ...rest } = JSON.parse(text);
      assert.ok(!/Банк не прислал|Нет подписи/.test(JSON.stringify(rest)));
      assert.ok(Array.isArray(blockers));
    }
  },
  async 'приложение рассказало само — модель в потоке не зовут'() {
    const asked: string[] = [];
    const { summaries } = await composeDay(
      places,
      records,
      (i, text, place) => {
        asked.push(text);
        return ask(i, text, place);
      },
    );
    const got = at(summaries);
    const flow = got.get('flow');
    assert.equal(flow?.made, 'app');
    assert.equal(got.has('flow-goal'), false);
    assert.ok(!asked.some((text) => text.includes('Сдал работу')));
    const missed = flow && missedAt(flow, places, records);
    assert.deepEqual(
      missed?.map(({ id }) => id),
      ['w4'],
    );
  },
  async 'запись приложения о человеке без общего отчёта — не вошла'() {
    const late = records.filter(({ id }) => id !== 's1');
    const { summaries } = await composeDay(places, late, ask);
    const co = at(summaries).get('co');
    assert.ok(co);
    const missed = missedAt(co, places, late).map(({ id }) => id);
    assert.deepEqual(missed, ['s2']);
  },
  async 'модель молчит — ждут место и всё над ним, соседи готовы'() {
    const { summaries, waiting } = await composeDay(
      ...([places, records] as const),
      async (i, text, place) =>
        place.id === 'pay'
          ? { ok: false, error: 'нет ответа' }
          : ask(i, text, place),
    );
    const got = at(summaries);
    assert.deepEqual(
      waiting.map(({ place }) => place.id),
      ['pay'],
    );
    assert.deepEqual(
      ['site', 'co', 'dep', 'flow'].map((id) => got.has(id)),
      [false, false, true, true],
    );

    // Следующий проход: готовое не составляют заново.
    const spent = calls.length;
    const next = await composeDay(places, records, ask, { ready: summaries });
    assert.ok(at(next.summaries).has('co'));
    assert.equal(calls.length - spent, 3);
  },
  async 'модель так и не ответила — перечень, помеха на месте'() {
    const silent: Ask = async () => ({ ok: false, error: 'нет ответа' });
    const { summaries, waiting } = await composeDay(places, records, silent, {
      giveUp: true,
    });
    const co = at(summaries).get('co');
    assert.deepEqual([co?.made, waiting.length], ['list', 0]);
    assert.deepEqual(co?.blockers, [BANK]);
  },
  async 'ответ не по схеме — не итог'() {
    const good = { text: 'Сделали', people: [] };
    const bad = [
      ...[null, {}, { ...good, text: ' ' }, { ...good, people: 'нет' }],
    ];
    const one = records.filter(({ placeId }) => placeId === 'dep');
    for (const value of bad) {
      const answer: Ask = async () => ({ ok: true, value });
      const { summaries, waiting } = await composeDay(places, one, answer);
      assert.deepEqual([summaries.length, waiting.length], [0, 1]);
    }
  },
  async 'имена и id людей модели не уходят'() {
    const sent: string[] = [];
    await composeDay(places, records, (i, text, place) => {
      sent.push(text);
      return ask(i, text, place);
    });
    assert.ok(sent.length > 0);
    assert.ok(!sent.some((text) => /p-(ann|boris|vera)/.test(text)));
  },
  'огромный день: посылка в пределе, лишнее не вошло'() {
    const place: Place = { id: 'co', kind: 'company', name: 'Большая' };
    const many = Array.from({ length: 400 }, (_, i) => ({
      ...{ people: [], entered: [`r${i}`] },
      text: 'слово '.repeat(300),
    }));
    const { text, taken } = sentTo(place, many);
    assert.equal(taken.length, LIMITS.sent / LIMITS.least);
    // Сверх слов — номера и скобки, до 40 знаков на запись.
    assert.ok(text.length < LIMITS.sent + taken.length * 40 + 200);
  },
  async 'запись пришла после итога — «не вошла»'() {
    const { summaries } = await composeDay(places, records, ask);
    const late: DayRecord = {
      ...{ id: 'late', kind: 'work', placeId: 'refund', at: 0 },
      text: 'Поздняя',
    };
    const all = [...records, late];
    const got = at(summaries);
    for (const id of ['refund', 'pay', 'site']) {
      const summary = got.get(id);
      assert.ok(summary);
      const missed = missedAt(summary, places, all).map(({ id }) => id);
      assert.deepEqual(missed, ['late']);
    }
  },
  async 'своя ссылка с точкой цела, чужая вырезана, метка заменена'() {
    const link = 'https://a.kz/x';
    const one = [
      {
        ...{ id: 'a', kind: 'report', placeId: 'dep' },
        at: 1,
        text: `Вот ${link} ${'и '.repeat(300)}`,
      },
    ];
    const answer: Ask = async () => ({
      ok: true,
      value: {
        text: `Ч1 сделал (${link}). См. http://b.kz/y, всё`,
        people: [],
      },
    });
    const { summaries } = await composeDay(places, one, answer);
    const text = at(summaries).get('dep')?.text;
    assert.equal(text, `исполнитель сделал (${link}). См. , всё`);
  },
  async 'строки приложения о людях выше не идут, текст — идёт'() {
    const sent: string[] = [];
    const named = records.map((r) =>
      r.id === 's1'
        ? { ...r, people: [{ personId: 'p-boris', text: 'Не сдал работу' }] }
        : r,
    );
    const inDep = places.map((p) =>
      p.id === 'flow' ? { ...p, parentId: 'dep' } : p,
    );
    await composeDay(inDep, named, (i, text, place) => {
      sent.push(text);
      return ask(i, text, place);
    });
    assert.ok(sent.some((text) => text.includes('Прошли урок 3')));
    assert.ok(!sent.some((text) => text.includes('Не сдал')));
  },
  async 'рассказ приложения о подразделении не гасит проект под ним'() {
    const tree: Place[] = [
      { id: 'co', kind: 'company', name: 'Школа' },
      { id: 'dep', kind: 'department', name: 'Набор', parentId: 'co' },
      { id: 'dep-goal', kind: 'goal', name: 'Анкеты', parentId: 'dep' },
      { id: 'pro', kind: 'project', name: 'Сайт', parentId: 'dep' },
    ];
    const at0 = { kind: 'work', at: 1, personId: 'p' };
    const day: DayRecord[] = [
      {
        id: 'g',
        kind: 'report',
        placeId: 'dep',
        at: 2,
        app: 'school',
        text: 'Набрали',
      },
      {
        ...at0,
        id: 'x',
        placeId: 'dep-goal',
        text: 'Анкета',
        blocker: 'Сервер упал',
      },
      { ...at0, id: 'y', placeId: 'pro', text: 'Вход' },
      { ...at0, id: 'z', placeId: 'pro', text: 'Выход' },
    ];
    const { summaries } = await composeDay(tree, day, ask);
    const got = at(summaries);
    assert.equal(got.has('dep-goal'), false);
    assert.equal(got.get('pro')?.made, 'model');
    const dep = got.get('dep');
    const co = got.get('co');
    assert.ok(dep && co);
    assert.deepEqual(co.entered.toSorted(), ['g', 'y', 'z']);
    const ids = (s: typeof dep) => missedAt(s, tree, day).map(({ id }) => id);
    assert.deepEqual([ids(dep), ids(co)], [['x'], ['x']]);
    // Помеху человека приложение не заслоняет.
    const texts = [dep, co].map((s) => s.blockers.map(({ text }) => text));
    assert.deepEqual(texts, [['Сервер упал'], ['Сервер упал']]);
  },
  async 'единственный итог ниже передаёт вверх, чем составлен'() {
    const day = records.filter(({ placeId }) => placeId === 'dep');
    const { summaries } = await composeDay(places, day, ask);
    assert.equal(at(summaries).get('dep')?.made, 'model');
    assert.equal(at(summaries).get('co')?.made, 'model');
  },
  async 'два общих отчёта: человек один раз'() {
    const twice = records.flatMap((r) =>
      r.id === 's1' ? [r, { ...r, id: 's3', text: 'Прошли урок 4' }] : [r],
    );
    const { summaries } = await composeDay(places, twice, ask);
    const flow = at(summaries).get('flow');
    assert.equal(flow?.people.length, 1);
    assert.ok(flow?.text.includes('урок 4'));
  },
  async 'сразу — не больше четырёх, и итог отдают по готовности'() {
    const many: Place[] = [
      { id: 'co', kind: 'company', name: 'Большая' },
      ...Array.from({ length: 10 }, (_, i) => ({
        ...{ id: `g${i}`, kind: 'goal' as const, name: `Дело ${i}` },
        parentId: 'co',
      })),
    ];
    const day = many.slice(1).flatMap(({ id }) =>
      ['a', 'b'].map((n) => ({
        ...{ id: `${id}${n}`, kind: 'work', placeId: id, at: 1, text: n },
      })),
    );
    let [now, most] = [0, 0];
    const ready: string[] = [];
    const slow: Ask = async (i, text, place) => {
      most = Math.max(most, ++now);
      await Bun.sleep(5);
      now -= 1;
      return ask(i, text, place);
    };
    const onReady = (s: { place: Place }) => ready.push(s.place.id);
    await composeDay(many, day, slow, { onReady });
    assert.deepEqual([most, ready.length, ready.at(-1)], [4, 11, 'co']);
  },
  'час сменили посреди сборки — начатый промежуток прежний'() {
    const zone = 'Asia/Oral';
    const [was, next] = [5, 19].map((hour) => ({ hour, timeZone: zone }));
    assert.ok(was && next);
    const upTo = momentOf('2027-01-11', 5, zone);
    const begun = nextBoundary(upTo, was);
    // Без записи о начатом граница уехала бы назад, внутрь собранного.
    assert.ok(nextBoundary(upTo, next) < begun);
    assert.equal(nextBoundary(begun, next), momentOf('2027-01-12', 19, zone));
  },
  'отчёт за 29-е, записанный 30-го в 00:05 Уральска, — в итоге 5:00'() {
    const zone = 'Asia/Oral';
    const said = momentOf('2026-12-30', 0, zone) + 5 * 60_000;
    assert.equal(iso(said), '2026-12-29T19:05');
    const moment = momentOfReport('2026-12-29', said, zone);
    const to = momentOf('2026-12-30', 5, zone);
    assert.ok(moment < to && moment >= momentOf('2026-12-29', 5, zone));
  },
  async 'модели — время по поясу компании, порядок и что над местом'() {
    const sent = new Map<string, Sent>();
    const spy: Ask = (i, text, place) => {
      sent.set(place.id, JSON.parse(text));
      return ask(i, text, place);
    };
    const mixed = hard.records.toReversed();
    await composeDay(hard.places, mixed, spy, { timeZone: 'Asia/Tokyo' });
    const order = sent.get('order');
    assert.deepEqual(order?.place.within, ['Витрина', 'Пекарня']);
    assert.deepEqual(
      order?.records.map(({ no, at }) => `${no} ${at}`),
      ['З1 14', 'З2 16', 'З3 18', 'З4 22'].map((s) =>
        s.replace(' ', ' 2027-01-11 ').concat(':00'),
      ),
    );
    assert.deepEqual(order?.later, []);
    // Выше — записи изнутри по порядку, под номерами вслед за своими.
    const co = sent.get('co')?.later ?? [];
    assert.deepEqual([co.length, co[0]?.no, co.at(-1)?.no], [12, 'З1', 'З12']);
    assert.ok(co.at(-1)?.text.startsWith('Согласие получили'));
  },
  async 'трудный день: верный ответ ловушек не задевает, неверный — задевает'() {
    const run = async (answer: Ask) => {
      const { summaries, waiting } = await composeDay(
        ...([hard.places, hard.records, answer] as const),
      );
      assert.deepEqual([summaries.length, waiting.length], [5, 0]);
      return traps.filter((t) => summaries.some(t.isCaught)).map((t) => t.what);
    };
    assert.deepEqual(await run(careful), []);
    const wrong: Ask = async (i, text, place) => {
      const said = await careful(i, text, place);
      return { ...said, value: { text: CARELESS, people: [], drop: [] } };
    };
    // Помех небрежный не трогает: ни потерянных, ни ложно помеченных.
    const lost = /^(?:настоящая помеха пропала|ложно помечена)/;
    const others = traps.filter(({ what }) => !lost.test(what));
    assert.deepEqual(
      await run(wrong),
      others.map(({ what }) => what),
    );
    // Чужое согласие код не примет; выпуск другого письма в том же деле от
    // нужного не отличит: пометка ложная, но помеха видна.
    const greedy: Ask = async (i, text, place) => {
      const said = await careful(i, text, place);
      const { blockers, records, later } = JSON.parse(text) as Sent & {
        readonly records: readonly { readonly text: string }[];
      };
      const all: readonly { no?: string; text: string }[] = [
        ...records,
        ...later,
      ];
      const pair = (blocker: RegExp, by: RegExp) => ({
        blocker: blockers.find((b) => blocker.test(b.text))?.no,
        by: all.find((r) => by.test(r.text))?.no,
      });
      if (!said.ok) return said;
      const value = said.value as { drop: unknown[] };
      const drop = [
        ...value.drop,
        pair(/кабинет пекарям/, /^Согласие/),
        pair(/скидках/, /праздничных/),
      ];
      return { ok: true, value: { ...value, drop } };
    };
    assert.deepEqual(await run(greedy), [
      'ложно помечена снятой: вышло другое письмо, не о скидках',
    ]);
  },
  async 'помеху помечает лишь поздняя запись, повтор виден последним'() {
    const kept = async (drop: unknown) => {
      const answer: Ask = async () => ({
        ok: true,
        value: { text: 'Сделали', people: [], drop },
      });
      const day = hard.records.filter(({ placeId }) => placeId === 'order');
      const { summaries } = await composeDay(hard.places, day, answer);
      const order = at(summaries).get('order');
      return order?.blockers
        .map((b) => `${b.topic}${b.maybeCleared ? '?' : ''}`)
        .join(', ');
    };
    // П1 — «Приём денег», 9 ч; П2 — «Оплата», 7 ч; П3 — «Корзина», 5 ч.
    const all = 'Приём денег, Оплата, Корзина';
    const drop = (blocker: unknown, by: unknown) => ({ blocker, by });
    assert.equal(await kept([drop('П3', 'З4')]), `${all}?`);
    assert.equal(await kept([drop('П1', 'З2')]), all);
    assert.equal(await kept([drop('П3', 'З1')]), all);
    const wrong = [
      ...[undefined, 'П3', [null], [drop('П9', 'З4')], [drop('П3', 'З9')]],
      ...[[drop('П3', 'П3')], [drop(3, 4)], [drop('З4', 'П3')]],
    ];
    for (const said of wrong) assert.equal(await kept(said), all);
    // Повтор: как ни назови, остаётся последняя; кольцо не убирает обе.
    const same = 'Приём денег, Корзина';
    assert.equal(await kept([drop('П2', 'П1')]), same);
    assert.equal(await kept([drop('П1', 'П2')]), same);
    assert.equal(await kept([drop('П1', 'П2'), drop('П2', 'П1')]), same);
    // Сняли одну из повторов — помечена и другая, если запись позже обеих.
    assert.equal(
      await kept([drop('П2', 'П1'), drop('П2', 'З4')]),
      'Корзина, Приём денег?',
    );
    assert.equal(
      await kept([drop('П3', 'П1'), drop('П3', 'З2')]),
      'Приём денег, Оплата',
      'живой повтор закрывает помеченный',
    );
  },
  async 'выше — живые раньше помеченных, пометка со ссылкой на запись'() {
    const { summaries } = await composeDay(hard.places, hard.records, careful);
    const co = at(summaries).get('co');
    const topics = co?.blockers.map(({ topic }) => topic);
    assert.deepEqual(topics, [
      ...['Выпуск кабинета', 'Открытие корзины', 'Приём денег'],
      ...['Печать заказа', 'Письмо о скидках', 'Корзина'],
    ]);
    const release = hard.records.find((r) => /^Согласие/.test(r.text));
    assert.ok(co && release);
    const { kind, id } = release;
    assert.deepEqual(co.blockers.at(-1)?.maybeCleared, { kind, id });
    // Живых пять — помеченной не видно, но она в счёте.
    const { shown, more } = shownBlockers(co);
    assert.ok(shown.every((b) => !b.maybeCleared));
    assert.deepEqual([shown.length, more], [5, 1]);
  },
  async 'помеху чужого дела запись не снимает, своего — и выше'() {
    // Под рассказом приложения модель не зовут: судит уровень выше.
    const told: DayRecord = {
      ...{ id: 'app', kind: 'report', placeId: 'order', app: 'school' },
      ...{ at: 1, text: 'Рассказ приложения' },
    };
    const run = async (word: RegExp) => {
      const answer: Ask = async (_, text) => {
        const { blockers, later } = JSON.parse(text) as Sent;
        const blocker = blockers.find((b) => word.test(b.text))?.no;
        const by = later.find((r) => /^Согласие/.test(r.text))?.no;
        const value = { text: 'Сделали', people: [], drop: [{ blocker, by }] };
        return { ok: true, value };
      };
      const day = [...hard.records, told];
      const { summaries } = await composeDay(hard.places, day, answer);
      const shop = at(summaries).get('shop');
      const found = shop?.blockers.find((b) => word.test(b.text));
      assert.ok(found);
      return found.maybeCleared !== undefined;
    };
    assert.equal(await run(/выпуск корзину/), true);
    assert.equal(await run(/выпуск кабинет/), false);
  },
  async 'выше цели — пять помех, по одной от места, остальные числом'() {
    const tree: Place[] = [
      { id: 'co', kind: 'company', name: 'Большая' },
      { id: 'loud', kind: 'goal', name: 'Шумное', parentId: 'co' },
      { id: 'calm', kind: 'goal', name: 'Тихое', parentId: 'co' },
    ];
    const day = Array.from({ length: 8 }, (_, i) => ({
      ...{ id: `b${i}`, kind: 'work', at: i, text: `Дело ${i}` },
      placeId: i === 0 ? 'calm' : 'loud',
      ...{ topic: `Тема ${i}`, blocker: `Помеха ${i}` },
    }));
    const { summaries } = await composeDay(tree, day, ask);
    const got = at(summaries);
    const [co, loud] = [got.get('co'), got.get('loud')];
    assert.ok(co && loud);
    const { shown, more } = shownBlockers(co);
    const order = shown.map(({ at }) => at);
    assert.deepEqual([order, more], [[7, 0, 6, 5, 4], 3]);
    assert.equal(shownBlockers(loud).shown.length, 7);
  },
  async 'длинный ответ режется по предложению, на крайний случай — по слову'() {
    const say = async (text: string, line: string) => {
      const answer: Ask = async () => ({
        ok: true,
        value: { text, people: [{ who: 'Ч1', text: line }] },
      });
      const day = records.filter(({ placeId }) => placeId === 'pay');
      const { summaries } = await composeDay(places, day, answer);
      const pay = at(summaries).get('pay');
      return [pay?.text, pay?.people[0]?.text];
    };
    const phrase = 'Проверили выпуск 2.1 и отдали его людям. ';
    const [text, line] = await say(phrase.repeat(20), phrase.repeat(9));
    assert.equal(text, phrase.repeat(14).trim());
    assert.equal(line, phrase.repeat(4).trim());
    const [, word] = await say('Да', `Собрали ${'длинное '.repeat(40)}`);
    assert.ok(word?.endsWith(' длинное…') && word.length <= 200);
  },
  'много помех и записей изнутри — посылка в пределе'() {
    const place: Place = { id: 'co', kind: 'company', name: 'Большая' };
    const many = Array.from({ length: 500 }, (_, i) => ({
      ...{ id: `r${i}`, kind: 'work', placeId: `p${i}`, at: i },
      text: 'слово '.repeat(100),
    }));
    const one = [{ text: 'Сделали', people: [], entered: ['a'] }];
    const sent = sentTo(place, one, { blockers: many, later: many });
    assert.ok(sent.text.length < 2 * LIMITS.checks + 1000);
    assert.equal(sent.proofs.at(-1)?.at, 499);
  },
};

let failed = 0;
for (const [name, run] of Object.entries(cases)) {
  try {
    await run();
    console.log(`да   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`НЕТ  ${name}\n     ${error}`);
  }
}
console.log(
  `${Object.keys(cases).length - failed} из ${Object.keys(cases).length}`,
);
process.exit(failed ? 1 : 0);
