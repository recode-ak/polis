import type { Ask } from './compose';

/** Что стоил один вызов; токенов сервис не назвал — нули. */
export type Call = {
  readonly place: string;
  readonly input: number;
  readonly cached: number;
  readonly output: number;
  readonly ms: number;
  readonly ok: boolean;
};

/** Срок вызова итога; у разбора сессий свой, 60 секунд. Самый долгий ответ пробы с `low` — 54,2. */
const TIMEOUT_MS = 120_000;

type Usage = {
  readonly prompt_tokens?: number;
  readonly completion_tokens?: number;
  readonly prompt_cache_hit_tokens?: number;
};
type Reply = {
  readonly choices?: readonly { readonly message?: { content?: string } }[];
  readonly usage?: Usage;
};

/**
 * Та же посылка, что у `OpenAiModel`, но со счётом токенов: он их отбрасывает.
 * Тело ответа и ключ в причину отказа не попадают.
 */
export function liveModel(
  spec: {
    readonly url: string;
    readonly name: string;
    readonly key: string;
    /**
     * Сколько рассуждать: `none`, `low`, `high`, `max`. Пусто — как решит
     * сервис; у DeepSeek это `high`, и итог компании не укладывается в срок.
     */
    readonly effort: string;
  },
  onCall: (call: Call) => void,
): Ask {
  return async (instructions, text, place) => {
    const started = performance.now();
    let usage: Usage = {};
    const done = (ok: boolean) =>
      onCall({
        place: `${place.kind} ${place.name}`,
        input: usage.prompt_tokens ?? 0,
        cached: usage.prompt_cache_hit_tokens ?? 0,
        output: usage.completion_tokens ?? 0,
        ms: performance.now() - started,
        ok,
      });
    try {
      const url = `${spec.url.replace(/\/+$/, '')}/chat/completions`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${spec.key}`,
        },
        body: JSON.stringify({
          model: spec.name,
          temperature: 0,
          ...(spec.effort && { reasoning_effort: spec.effort }),
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: instructions },
            { role: 'user', content: text },
          ],
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        done(false);
        return { ok: false, error: `код ${response.status}` };
      }
      const reply = (await response.json()) as Reply;
      usage = reply.usage ?? {};
      const said = reply.choices?.[0]?.message?.content ?? '';
      const json = said.slice(said.indexOf('{'), said.lastIndexOf('}') + 1);
      const value: unknown = JSON.parse(json);
      done(true);
      return { ok: true, value };
    } catch {
      done(false);
      return { ok: false, error: 'нет ответа или он не JSON' };
    }
  };
}

type Sent = {
  readonly place: { readonly peopleLimit: number };
  readonly records: readonly {
    readonly who: readonly string[];
    readonly text: string;
  }[];
  readonly inside: readonly {
    readonly text: string;
    readonly people: readonly { readonly who: string }[];
  }[];
};

/**
 * Поддельная: склеивает начала записей, помех не снимает. Проверяет ход, а не
 * качество. Счёт токенов — прикидка, 3 знака на токен.
 */
export const fakeModel =
  (onCall: (call: Call) => void): Ask =>
  async (instructions, text, about) => {
    const { place, records, inside } = JSON.parse(text) as Sent;
    const all = [...records, ...inside];
    const who = [
      ...records.flatMap((r) => r.who),
      ...inside.flatMap((s) => s.people.map((p) => p.who)),
    ];
    const value = {
      text: all.map((r) => r.text.slice(0, 80)).join('; '),
      people: place.peopleLimit
        ? [...new Set(who)].map((who) => ({ who, text: 'Работал над делом' }))
        : [],
      drop: [],
    };
    const tokens = (signs: number) => Math.ceil(signs / 3);
    onCall({
      place: `${about.kind} ${about.name}`,
      input: tokens(instructions.length + text.length),
      cached: 0,
      output: tokens(JSON.stringify(value).length),
      ...{ ms: 0, ok: true },
    });
    return { ok: true, value };
  };
