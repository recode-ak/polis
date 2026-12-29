import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  type Blocker,
  composeDay,
  type DayRecord,
  type DaySummary,
  missedAt,
  shownBlockers,
} from './compose';
import { companyDays } from './data';
import { hard, traps } from './hard';
import { type Call, fakeModel, liveModel } from './model';
import { sample } from './sample';
import {
  DEFAULT_TIME,
  dayOfWindow,
  lastBoundary,
  momentOf,
  nextBoundary,
} from './window';

// Проба итога дня: качество и цена. Как запускать — step-3-checks.md, «Проба качества и цены».

const { values: said } = parseArgs({
  options: {
    data: { type: 'string' },
    company: { type: 'string' },
    hard: { type: 'boolean', default: false },
    from: { type: 'string', default: '2027-01-11' },
    to: { type: 'string' },
    hour: { type: 'string', default: String(DEFAULT_TIME.hour) },
    zone: { type: 'string', default: DEFAULT_TIME.timeZone },
    live: { type: 'boolean', default: false },
    'price-in': { type: 'string' },
    'price-out': { type: 'string' },
    out: { type: 'string' },
  },
});

const time = { hour: Number(said.hour), timeZone: said.zone };
if (!Number.isInteger(time.hour) || time.hour < 0 || time.hour > 23)
  throw new Error('--hour — целое от 0 до 23');
const shift = time.hour < 12 ? 1 : 0;
const windowOf = (day: string) => {
  const date = Temporal.PlainDate.from(day).add({ days: shift }).toString();
  const to = momentOf(date, time.hour, time.timeZone);
  return { from: lastBoundary(to - 1, time), to };
};
const start = windowOf(said.from).from;
const end = windowOf(said.to ?? said.from).to;

const calls: Call[] = [];
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} с`;
const onCall = (call: Call) => {
  calls.push(call);
  const { place, ms, ok, input, output } = call;
  console.error(
    `${ok ? 'ответ' : 'НЕТ ОТВЕТА'} ${seconds(ms)}, токенов ${input}+${output}: ${place}`,
  );
};
const { MODEL_URL: url, MODEL_NAME: name, MODEL_KEY: key } = process.env;
const effort = process.env.MODEL_EFFORT ?? 'low';
if (said.live && !(url && name && key))
  throw new Error('Для --live нужны MODEL_URL, MODEL_NAME, MODEL_KEY');
const ask =
  said.live && url && name && key
    ? liveModel({ url, name, key, effort }, onCall)
    : fakeModel(onCall);

if (said.data && !said.company) throw new Error('С --data нужна --company');
const reading = performance.now();
const { company, places, records, names } =
  said.data && said.company
    ? await companyDays(said.data, said.company, start, end, time)
    : said.hard
      ? hard
      : sample;
console.error(
  `прочитано за ${seconds(performance.now() - reading)}: мест ${places.length}, записей ${records.length}`,
);
const placeNames = new Map(places.map(({ id, name }) => [id, name]));

const numbers = (text: string) => text.match(/\d+(?:[.,]\d+)*/g) ?? [];

/** На что смотреть человеку первым: признаки, а не приговор. */
function signs(summary: DaySummary, source: string): string[] {
  if (summary.made !== 'model') return [];
  const { text, people } = summary;
  const all = [text, ...people.map((p) => p.text ?? '')].join(' ');
  const strange = numbers(all).filter((n) => !numbers(source).includes(n));
  const named = names.filter((n) => all.includes(n));
  const has = (words: RegExp) => words.test(all) && !words.test(source);
  return [
    ...(strange.length ? [`числа не из материала: ${strange.join(', ')}`] : []),
    ...(named.length ? [`имён в тексте: ${named.length}`] : []),
    ...(has(/принят/i) ? ['«принято», которого в записях нет'] : []),
    ...(has(/исполнител/i) ? ['была метка человека'] : []),
    ...(/коммит|ветк|гейт|рефактор|деплой/i.test(all)
      ? ['слова разработки']
      : []),
    ...([...text].length > 500 ? ['длиннее 500 знаков'] : []),
    ...(/не (?:выпущен|вышл|отдан)/i.test(all)
      ? ['«не выпущено»: сверить с поздними записями']
      : []),
    ...(/расход[яи]т|противореч|разнятся/i.test(all)
      ? ['пишет о споре итогов']
      : []),
    ...(/\bv?\d+\.\d+\.\d+/.test(all) ? ['номер версии'] : []),
    ...(/…$/m.test([text, ...people.map((p) => p.text ?? '')].join('\n'))
      ? ['обрывается']
      : []),
  ];
}

/** Итог страницей: слова, люди, помехи, приписка, сомнения. */
function pageOf(summary: DaySummary, now: readonly DayRecord[]): string {
  const { place, text, people, dropped = [], made } = summary;
  const entered = new Set(summary.entered);
  const source = now
    .filter(({ id }) => entered.has(id))
    .map((r) => `${r.text} ${r.topic ?? ''}`)
    .join(' ');
  const missed = missedAt(summary, places, now).length;
  const { shown, more } = shownBlockers(summary);
  const told = ({ placeId, topic, text, maybeCleared }: Blocker) => {
    const where = [placeNames.get(placeId), topic].filter(Boolean).join(' · ');
    const proof = now.find(({ id }) => id === maybeCleared?.id);
    const mark = proof ? ` — ВОЗМОЖНО, СНЯТА ← ${proof.text}` : '';
    return `(${where}): ${text}${mark}`;
  };
  const caught = said.hard ? traps.filter((t) => t.isCaught(summary)) : [];
  return [
    `### ${place.name} (${place.kind}, ${made})`,
    text,
    ...people.map((p, i) => `- человек ${i + 1}: ${p.text ?? 'весь итог'}`),
    ...shown.map((b) => `- мешает ${told(b)}`),
    ...(more > 0 ? [`- и ещё помех: ${more}`] : []),
    // Дальше — для судьи: приложение этого не видит.
    ...summary.blockers
      .slice(shown.length)
      .map((b) => `- не видно: ${told(b)}`),
    ...dropped.map(({ text, by }) => `- убран повтор: ${text} ← ${by}`),
    ...(missed ? [`- не вошли: ${missed}`] : []),
    ...signs(summary, source).map((d) => `- СМОТРЕТЬ: ${d}`),
    ...caught.map(({ what }) => `- ЛОВУШКА: ${what}`),
  ].join('\n');
}

const [priceIn, priceOut] = [said['price-in'], said['price-out']].map(Number);
function cost(filled: number): string {
  const sum = (pick: (call: Call) => number) =>
    calls.reduce((total, call) => total + pick(call), 0);
  const [input, output] = [sum((c) => c.input), sum((c) => c.output)];
  const failed = calls.filter(({ ok }) => !ok).length;
  const slowest = Math.max(0, ...calls.map(({ ms }) => ms));
  const lines = [
    '## Цена',
    `Модель: ${said.live ? `из MODEL_*, рассуждение: ${effort || 'не названо'}` : 'поддельная, токены — прикидка'}`,
    `Дней с итогом: ${filled}; вызовов ${calls.length}, без ответа ${failed}, самый долгий ${seconds(slowest)}`,
    `Токенов: вход ${input} (из кеша ${sum((c) => c.cached)}), выход ${output}`,
  ];
  if (priceIn && priceOut && filled > 0) {
    const spent = (input * priceIn + output * priceOut) / 1_000_000;
    const month = (spent / filled) * 30;
    lines.push(
      `Деньги: ${spent.toFixed(4)} за всё, ${month.toFixed(2)} за 30 таких дней — в валюте цен, кеш по полной цене`,
    );
  }
  return lines.join('\n');
}

// Обрыв посреди пробы не теряет готового: файл переписывается после каждого
// итога, последняя строка говорит, докуда дошли.
const pages: string[] = [`# ${company}: итоги дня`];
const file = said.out && join(said.out, 'day-summary.md');
if (said.out) mkdirSync(said.out, { recursive: true });
const save = (tail: readonly string[]) => {
  if (file) writeFileSync(file, `${[...pages, ...tail].join('\n\n')}\n`);
};

let filled = 0;
for (let from = start; from < end; from = nextBoundary(from, time)) {
  const to = nextBoundary(from, time);
  const date = dayOfWindow(to, time);
  const now = records.filter(({ at }) => at >= from && at < to);
  const [before, started] = [calls.length, performance.now()];
  const soFar: string[] = [];
  const day = await composeDay(places, now, ask, {
    timeZone: time.timeZone,
    onReady: (summary) => {
      soFar.push(pageOf(summary, now));
      save([`## ${date}: не закончен`, ...soFar, cost(filled)]);
    },
  });
  if (day.summaries.length > 0) filled += 1;
  const took = seconds(performance.now() - started);
  const used = calls.length - before;
  const page = [
    `## ${date}: записей ${now.length}, вызовов ${used}, ${took}`,
    ...day.summaries.toReversed().map((summary) => pageOf(summary, now)),
    ...day.waiting.map(
      ({ place, reason }) => `### ${place.name}: итога нет — ${reason}`,
    ),
  ];
  pages.push(...page);
  save([cost(filled)]);
  if (file) console.log(page[0]);
  else console.log(`${page.join('\n\n')}\n`);
}
console.log(cost(filled));
