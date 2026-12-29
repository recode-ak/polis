import { err, ok, type Result } from 'dmg-core';
import * as v from 'valibot';
import type { LanguageModel } from './language-model';

/** Срок одного вызова вместе с чтением ответа, если не назван другой. */
const TIMEOUT_MS = 60_000;

/** Какая модель: из настроек запуска. */
export type OpenAiModelSpec = {
  /** Адрес API, к нему добавится `/chat/completions`. */
  readonly url: string;
  readonly name: string;
  readonly key: string;
};

/** Как звать модель; у каждого дела свои. */
export type OpenAiModelOptions = {
  readonly timeoutMs?: number;
  /** Глубина рассуждения, `reasoning_effort`; нет — как у поставщика. */
  readonly effort?: string;
};

const Completion = v.object({
  choices: v.looseTuple([
    v.object({ message: v.object({ content: v.string() }) }),
  ]),
});

const NOT_JSON = 'ответ не JSON';

/**
 * Модель за OpenAI-совместимым API, в JSON-режиме. Тело ответа, текст
 * исключения и адрес в причину отказа не попадают: в них бывают слова
 * людей и ключ.
 */
export class OpenAiModel implements LanguageModel {
  readonly name: string;

  constructor(
    private readonly spec: OpenAiModelSpec,
    private readonly options: OpenAiModelOptions = {},
  ) {
    this.name = spec.name;
  }

  async askJson(
    instructions: string,
    text: string,
  ): Promise<Result<unknown, string>> {
    let body: string;
    try {
      const response = await this.send(instructions, text);
      if (!response.ok) return err(`код ${response.status}`);
      body = await response.text();
    } catch {
      return err('нет ответа');
    }
    try {
      const { choices } = v.parse(Completion, JSON.parse(body));
      return ok(JSON.parse(objectIn(choices[0].message.content)));
    } catch {
      return err(NOT_JSON);
    }
  }

  private send(instructions: string, text: string): Promise<Response> {
    const { url, name, key } = this.spec;
    const { timeoutMs = TIMEOUT_MS, effort } = this.options;
    return fetch(`${url.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: name,
        temperature: 0,
        ...(effort && { reasoning_effort: effort }),
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: instructions },
          { role: 'user', content: text },
        ],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  }
}

/** Объект без ограждений и слов вокруг: JSON-режим есть не у каждой модели. */
const objectIn = (text: string): string =>
  text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
