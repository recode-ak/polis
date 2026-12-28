import { strict as assert } from 'node:assert';
import {
  type Ask,
  composeDay,
  type DayRecord,
  LIMITS,
  missedAt,
  type Place,
  sentTo,
} from './compose';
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
const iso = (at: number) => new Date(at).toISOString().slice(0, 16);
const { places, records } = sample;
const calls: Call[] = [];
const ask = fakeModel(calls);
const at = (summaries: Awaited<ReturnType<typeof composeDay>>['summaries']) =>
  new Map(summaries.map((s) => [s.place.id, s]));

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
    const { blockers } = at(summaries).get('co') ?? { blockers: [] };
    assert.deepEqual(blockers, ['Банк не прислал боевые ключи']);
  },
  async 'модель забыла помеху — дописал код'() {
    const forgetful: Ask = async () => ({
      ok: true,
      value: { text: 'Сделали', people: [], blockers: [] },
    });
    const { summaries } = await composeDay(places, records, forgetful);
    const { blockers } = at(summaries).get('co') ?? { blockers: [] };
    assert.deepEqual(blockers, ['Банк не прислал боевые ключи']);
  },
  async 'приложение рассказало само — модель в потоке не зовут'() {
    const asked: string[] = [];
    const { summaries } = await composeDay(places, records, (i, text) => {
      asked.push(text);
      return ask(i, text);
    });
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
      async (i, text) =>
        text.includes('"name":"Оплата"') && text.includes('"kind":"goal"')
          ? { ok: false, error: 'нет ответа' }
          : ask(i, text),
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
    assert.deepEqual(co?.blockers, ['Банк не прислал боевые ключи']);
  },
  async 'ответ не по схеме, с меткой или чужой ссылкой — не итог'() {
    const good = { text: 'Сделали', people: [], blockers: [] };
    const bad = [
      ...[null, {}, { ...good, text: ' ' }, { ...good, people: 'нет' }],
      { ...good, text: 'Ч1 починил вход' },
      { ...good, text: 'Смотрите http://example.com' },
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
    await composeDay(places, records, (i, text) => {
      sent.push(text);
      return ask(i, text);
    });
    assert.ok(sent.length > 0);
    assert.ok(!sent.some((text) => /p-(ann|boris|vera)/.test(text)));
  },
  'огромный день: посылка в пределе, лишнее не вошло'() {
    const place: Place = { id: 'co', kind: 'company', name: 'Большая' };
    const many = Array.from({ length: 400 }, (_, i) => ({
      ...{ people: [], blockers: [], entered: [`r${i}`] },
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
