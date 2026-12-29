import { parseArgs } from 'node:util';
import { OpenAiModel } from '@polis/be-app';
import {
  type Ask,
  fakeAsk,
  gatherHard,
} from '../../../../../backend/reports/src/week-summary/hard-week.fixture';
import { caughtBy } from './traps';

// Проба указаний недели на выдуманном материале. Как запускать —
// contract-build.md, «Фаза 0: проба».

const { live } = parseArgs({
  options: { live: { type: 'boolean', default: false } },
}).values;
const { MODEL_URL: url, MODEL_NAME: name, MODEL_KEY: key } = process.env;

type Usage = {
  readonly prompt_tokens?: number;
  readonly completion_tokens?: number;
  readonly prompt_cache_hit_tokens?: number;
};
const calls: { readonly ms: number; readonly usage: Usage }[] = [];

/** Та же посылка, что у сервиса; токены он отбрасывает — читаем их из копии. */
function liveAsk(): Ask {
  if (!url || !name || !key) {
    console.error('Для --live нужны MODEL_URL, MODEL_NAME, MODEL_KEY');
    process.exit(2);
  }
  const network = globalThis.fetch;
  const counted = async (...sent: Parameters<typeof network>) => {
    const started = performance.now();
    const response = await network(...sent);
    const body = await response.text();
    calls.push({ ms: performance.now() - started, usage: usageIn(body) });
    return new Response(body, { status: response.status });
  };
  globalThis.fetch = Object.assign(counted, { preconnect: network.preconnect });
  // Как звать модель об итогах — SUMMARY_MODEL в runners/assembly/src/app.ts.
  const how = { effort: 'low', timeoutMs: 120_000 };
  const model = new OpenAiModel({ url, name, key }, how);
  return (text, _, instructions) => model.askJson(instructions, text);
}
function usageIn(body: string): Usage {
  try {
    return (JSON.parse(body) as { usage?: Usage }).usage ?? {};
  } catch {
    return {};
  }
}

const gathered = await gatherHard(live ? liveAsk() : fakeAsk);
/** Строка компании — на глаз: целые предложения до 200 знаков, у перечня — первая строка. */
const briefOf = ({ made, text }: { made: string; text: string }) => {
  const [first = ''] = text.split('\n');
  if (made === 'list' || text.length <= 200) return first;
  const end = text.slice(0, 200).search(/[.!?][^.!?]*$/);
  return end > 0 ? text.slice(0, end + 1) : `${text.slice(0, 199)}…`;
};

for (const one of gathered) {
  const { where, report, listed, said, why, question } = one;
  const length = said === undefined ? '' : `, ответ ${said} знаков`;
  console.log(
    `\n## ${where} — ${report.made}${length}${why ? `: ${why}` : ''}`,
  );
  console.log(`\n${report.text}\n`);
  console.log(`brief: ${briefOf(report)}`);
  if (listed) console.log(`brief перечня: ${briefOf(listed)}`);
  for (const { text, day, maybeCleared } of report.blockers) {
    const by = maybeCleared && ` — возможно, снята ${maybeCleared.day}`;
    console.log(`- помеха, ${day}: ${text}${by ?? ''}`);
  }
  // Итог одного дня модель не писала: ловить в нём нечего.
  if (report.made !== 'model') continue;
  for (const { what } of caughtBy({ id: one.id, question, report }))
    console.log(`ЛОВУШКА: ${what}`);
}

const sum = (pick: (usage: Usage) => number | undefined) =>
  calls.reduce((all, { usage }) => all + (pick(usage) ?? 0), 0);
const asked = gathered.filter(({ question }) => question).length;
const longest = Math.max(0, ...calls.map(({ ms }) => ms)) / 1000;
console.log(
  `\nМодель: ${live ? name : 'поддельная'}. Отчётов ${gathered.length}, вызовов ${asked}`,
);
if (live)
  console.log(
    `Токенов: вход ${sum((u) => u.prompt_tokens)} (из кеша ${sum((u) => u.prompt_cache_hit_tokens)}), выход ${sum((u) => u.completion_tokens)}; самый долгий ответ ${longest.toFixed(1)} с`,
  );
