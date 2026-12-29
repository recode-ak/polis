/** Что стоил один вызов; токенов сервис не назвал — нули. */
export type Call = {
  readonly place: string;
  readonly input: number;
  readonly cached: number;
  readonly output: number;
  readonly ms: number;
};

/** Что сказал разбор сессии: для дня, который заводит сама проба. */
export type Told = {
  readonly topic: string;
  readonly phrase: string;
  readonly blocker?: string | undefined;
};

type Options = {
  /** Настоящая модель, и только по этому адресу; нет — отвечает поддельная. */
  readonly live: { readonly url: string; readonly effort: string } | undefined;
  /** Чем кончилась работа: по словам человека в разговоре. */
  readonly tell: (talk: string) => Told | undefined;
  readonly onCall: (call: Call) => void;
};
type Sent = {
  readonly messages: readonly { readonly content: string }[];
  readonly reasoning_effort?: string;
};
type Noted = { readonly at: string; readonly no: string };
type Question = {
  readonly place: {
    readonly kind: string;
    readonly name: string;
    readonly peopleLimit: number;
  };
  readonly records: readonly (Noted & {
    readonly who: readonly string[];
    readonly text: string;
  })[];
  readonly inside: readonly {
    readonly text: string;
    readonly people: readonly { readonly who: string }[];
  }[];
  readonly blockers: readonly (Noted & { readonly where: string })[];
  readonly later: readonly (Noted & { readonly where: string })[];
};
type Usage = {
  readonly prompt_tokens?: number;
  readonly completion_tokens?: number;
  readonly prompt_cache_hit_tokens?: number;
};

/**
 * Сервис зовёт модель через `fetch`, и токенов из ответа не отдаёт. Поэтому
 * проба встаёт на место `fetch`: считает вызовы итога, а всему, кроме модели,
 * отказывает — наружу больше не уходит ничего.
 */
export function watchModel({ live, tell, onCall }: Options): void {
  const network = globalThis.fetch;
  const onlyModel = live && `${live.url.replace(/\/+$/, '')}/chat/completions`;

  const answer = async (
    url: string,
    init: RequestInit | undefined,
  ): Promise<Response> => {
    if (!url.endsWith('/chat/completions'))
      throw new Error('Проба в сеть не ходит');
    const sent = JSON.parse(String(init?.body)) as Sent;
    const [instructions = '', text = ''] = sent.messages.map((m) => m.content);
    const question = questionIn(text);
    // Разбор сессии: слова известны заранее, живой модели он не нужен.
    if (!question) {
      const told = tell(text);
      if (!told) throw new Error('Проба разбирает только свои сессии');
      return reply(told, {});
    }
    const { place } = question;
    const started = performance.now();
    let usage: Usage = {};
    try {
      if (!live) {
        const said = retold(question);
        const tokens = (...words: string[]) =>
          Math.ceil(words.join('').length / 3);
        usage = {
          prompt_tokens: tokens(instructions, text),
          completion_tokens: tokens(JSON.stringify(said)),
        };
        return reply(said, usage);
      }
      if (url !== onlyModel) throw new Error('Проба в сеть не ходит');
      const body = live.effort
        ? { ...sent, reasoning_effort: live.effort }
        : sent;
      const res = await network(url, { ...init, body: JSON.stringify(body) });
      const { status } = res;
      const got = await res.text();
      usage = usageIn(got);
      return new Response(got, { status });
    } finally {
      onCall({
        place: `${place.kind} ${place.name}`,
        input: usage.prompt_tokens ?? 0,
        cached: usage.prompt_cache_hit_tokens ?? 0,
        output: usage.completion_tokens ?? 0,
        ms: performance.now() - started,
      });
    }
  };
  globalThis.fetch = Object.assign(
    (input: string | URL | Request, init?: RequestInit) =>
      answer(input instanceof Request ? input.url : String(input), init),
    { preconnect: network.preconnect },
  );
}

/**
 * Вопрос итога узнаём по виду: место и записи есть только у него; у недели
 * вместо записей — дни.
 */
function questionIn(text: string): Question | undefined {
  try {
    type Week = { readonly days: readonly { no: string; text: string }[] };
    const asked = JSON.parse(text) as Partial<Question & Week> | null;
    if (!asked?.place) return undefined;
    if (asked.records) return asked as Question;
    const records = asked.days?.map((day) => ({ ...day, at: '', who: [] }));
    return records && ({ ...asked, records, later: [] } as unknown as Question);
  } catch {
    return undefined;
  }
}

const reply = (said: object, usage: Usage): Response =>
  Response.json({
    ...{ choices: [{ message: { content: JSON.stringify(said) } }], usage },
  });

/** Ответ не JSON — токенов в нём нет, а что он плох, скажет сервис. */
function usageIn(body: string): Usage {
  try {
    return (JSON.parse(body) as { usage?: Usage }).usage ?? {};
  } catch {
    return {};
  }
}

/**
 * Поддельный пересказ: начала записей подряд; помеха снята любой поздней
 * записью того же дела. Проверяет ход, а не качество.
 */
function retold({ place, records, inside, blockers, later }: Question) {
  const who = [
    ...records.flatMap((r) => r.who),
    ...inside.flatMap((s) => s.people.map((p) => p.who)),
  ];
  const proofs = [
    ...records.map((r) => ({ ...r, where: place.name })),
    ...later,
  ];
  return {
    text: [...records, ...inside].map((r) => r.text.slice(0, 80)).join('; '),
    people: place.peopleLimit
      ? [...new Set(who)].map((who) => ({ who, text: 'Работал над делом' }))
      : [],
    drop: blockers.flatMap(({ no, at, where }) => {
      const by = proofs.find((p) => p.where === where && p.at > at);
      return by ? [{ blocker: no, by: by.no }] : [];
    }),
  };
}
