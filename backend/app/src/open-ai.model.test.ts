import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { ok } from 'dmg-core';
import { OpenAiModel, type OpenAiModelOptions } from './open-ai.model';

// Перенесено из chronicle, `src/infra/openai-llm.test.ts`; модель — сервер
// теста на своей машине. Живой модели и ключа из среды здесь нет.

const KEY = 'key-that-nobody-prints';
const WORDS = 'слова сессии';

let answer: (request: Request) => Response | Promise<Response>;
let asked: { path: string; auth: string | null; body: unknown }[];
let server: Bun.Server<undefined>;
beforeEach(() => {
  asked = [];
  server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      asked.push({
        path: new URL(request.url).pathname,
        auth: request.headers.get('authorization'),
        body: await request.json(),
      });
      return answer(request);
    },
  });
});
afterEach(() => server.stop(true));

const said = (content: unknown) =>
  Response.json({ choices: [{ message: { content } }] });
const model = (path = '/v1', options?: OpenAiModelOptions) =>
  new OpenAiModel(
    { url: `http://127.0.0.1:${server.port}${path}`, name: 'm-1', key: KEY },
    options,
  );
/** Почему не вышло. */
const reason = async (asking = model()) => {
  const res = await asking.askJson('указания', WORDS);
  if (res.ok) throw new Error('модель ответила');
  expect(res.error).not.toContain(KEY);
  expect(res.error).not.toContain(WORDS);
  return res.error;
};

describe('OpenAiModel', () => {
  it('адрес, ключ, имя модели, JSON-режим, указания отдельно от слов', async () => {
    answer = () => said('{"sum": 4}');
    for (const path of ['/v1', '/v1/']) {
      const res = await model(path).askJson('указания', WORDS);
      expect(res).toEqual(ok({ sum: 4 }));
    }
    expect(asked[1]).toEqual({
      path: '/v1/chat/completions',
      auth: `Bearer ${KEY}`,
      body: {
        model: 'm-1',
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'указания' },
          { role: 'user', content: WORDS },
        ],
      },
    });
    expect(asked[0]).toEqual(asked[1] as never);
  });

  it('О75: глубина названа — она в посылке, остальное то же; нет — поля нет', async () => {
    answer = () => said('{}');
    await model().askJson('указания', WORDS);
    await model('/v1', { effort: 'low' }).askJson('указания', WORDS);
    const [plain, low] = asked.map(({ body }) => body as object);
    expect(plain).not.toHaveProperty('reasoning_effort');
    expect(low).toEqual({ ...plain, reasoning_effort: 'low' });
  });

  it('объект берётся и из ограждений, и из текста вокруг', async () => {
    answer = () => said('Вот:\n```json\n{"a": {"b": 1}}\n```\nГотово');
    const res = await model().askJson('указания', WORDS);
    expect(res).toEqual(ok({ a: { b: 1 } }));
  });

  it('код ответа — только он, без тела', async () => {
    answer = () => new Response(`${WORDS} ${KEY}`, { status: 503 });
    expect(await reason()).toBe('код 503');
    answer = () => new Response('', { status: 401 });
    expect(await reason()).toBe('код 401');
  });

  it('ответ не тот: не JSON, без слов, оборван', async () => {
    const wrong = [
      () => new Response(WORDS),
      () => Response.json({ note: WORDS }),
      () => Response.json(null),
      () => said(null),
      () => said(WORDS),
      () => said(`{"topic": "${WORDS}`),
    ];
    for (const next of wrong) {
      answer = next;
      expect(await reason()).toBe('ответ не JSON');
    }
  });

  it('нет соединения, нет ответа в срок, срок вышел посреди ответа', async () => {
    const slow = model('/v1', { timeoutMs: 50 });
    answer = async () => {
      await Bun.sleep(300);
      return said('{}');
    };
    expect(await reason(slow)).toBe('нет ответа');
    answer = () =>
      new Response(
        new ReadableStream({
          async start(stream) {
            stream.enqueue(new TextEncoder().encode('{"choices":'));
            await Bun.sleep(300);
            stream.close();
          },
        }),
      );
    expect(await reason(slow)).toBe('нет ответа');
    const gone = model();
    await server.stop(true);
    expect(await reason(gone)).toBe('нет ответа');
  });
});
