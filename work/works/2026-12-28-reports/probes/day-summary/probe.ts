import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { composeDay, type DaySummary, missedAt } from './compose';
import { companyDays } from './data';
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
const { MODEL_URL: url, MODEL_NAME: name, MODEL_KEY: key } = process.env;
if (said.live && !(url && name && key))
  throw new Error('Для --live нужны MODEL_URL, MODEL_NAME, MODEL_KEY');
const ask =
  said.live && url && name && key
    ? liveModel({ url, name, key }, calls)
    : fakeModel(calls);

if (said.data && !said.company) throw new Error('С --data нужна --company');
const { company, places, records, names } =
  said.data && said.company
    ? await companyDays(said.data, said.company, start, end, time)
    : sample;

const numbers = (text: string) => text.match(/\d+(?:[.,]\d+)*/g) ?? [];

/** На что смотреть человеку первым: признаки, а не приговор. */
function signs(summary: DaySummary, source: string): string[] {
  if (summary.made !== 'model') return [];
  const { text, people, blockers } = summary;
  const all = [text, ...people.map((p) => p.text ?? ''), ...blockers].join(' ');
  const strange = numbers(all).filter((n) => !numbers(source).includes(n));
  const named = names.filter((n) => all.includes(n));
  const has = (words: RegExp) => words.test(all) && !words.test(source);
  return [
    ...(strange.length ? [`числа не из материала: ${strange.join(', ')}`] : []),
    ...(named.length ? [`имён в тексте: ${named.length}`] : []),
    ...(has(/принят/i) ? ['«принято», которого в записях нет'] : []),
    ...(/коммит|ветк|гейт|рефактор|деплой/i.test(all)
      ? ['слова разработки']
      : []),
    ...([...text].length > 500 ? ['длиннее 500 знаков'] : []),
  ];
}

const pages: string[] = [`# ${company}: итоги дня`];
let filled = 0;
for (let from = start; from < end; from = nextBoundary(from, time)) {
  const to = nextBoundary(from, time);
  const now = records.filter(({ at }) => at >= from && at < to);
  const before = calls.length;
  const day = await composeDay(places, now, ask);
  if (day.summaries.length > 0) filled += 1;
  const used = calls.length - before;
  pages.push(
    `## ${dayOfWindow(to, time)}: записей ${now.length}, вызовов ${used}`,
  );
  for (const summary of day.summaries.toReversed()) {
    const { place, text, people, blockers, made } = summary;
    const entered = new Set(summary.entered);
    const source = now
      .filter(({ id }) => entered.has(id))
      .map((r) => `${r.text} ${r.topic ?? ''} ${r.blocker ?? ''}`)
      .join(' ');
    const missed = missedAt(summary, places, now).length;
    const doubts = signs(summary, source);
    pages.push(
      [
        `### ${place.name} (${place.kind}, ${made})`,
        text,
        ...people.map((p, i) => `- человек ${i + 1}: ${p.text ?? 'весь итог'}`),
        ...blockers.map((b) => `- мешает: ${b}`),
        ...(missed ? [`- не вошли: ${missed}`] : []),
        ...doubts.map((d) => `- СМОТРЕТЬ: ${d}`),
      ].join('\n'),
    );
  }
  for (const { place, reason } of day.waiting)
    pages.push(`### ${place.name}: итога нет — ${reason}`);
}

const sum = (pick: (call: Call) => number) =>
  calls.reduce((total, call) => total + pick(call), 0);
const [input, output] = [sum((c) => c.input), sum((c) => c.output)];
const failed = calls.filter(({ ok }) => !ok).length;
const slowest = Math.round(Math.max(0, ...calls.map(({ ms }) => ms)));
const cost = [
  '## Цена',
  `Модель: ${said.live ? 'из MODEL_*' : 'поддельная, токены — прикидка'}`,
  `Дней с итогом: ${filled}; вызовов ${calls.length}, без ответа ${failed}, самый долгий ${slowest} мс`,
  `Токенов: вход ${input} (из кеша ${sum((c) => c.cached)}), выход ${output}`,
];
const [priceIn, priceOut] = [said['price-in'], said['price-out']].map(Number);
if (priceIn && priceOut && filled > 0) {
  const spent = (input * priceIn + output * priceOut) / 1_000_000;
  const month = (spent / filled) * 30;
  cost.push(
    `Деньги: ${spent.toFixed(4)} за всё, ${month.toFixed(2)} за 30 таких дней — в валюте цен, кеш по полной цене`,
  );
}
pages.push(cost.join('\n'));

const report = `${pages.join('\n\n')}\n`;
if (said.out) {
  mkdirSync(said.out, { recursive: true });
  await Bun.write(join(said.out, 'day-summary.md'), report);
  console.log(cost.join('\n'));
} else console.log(report);
