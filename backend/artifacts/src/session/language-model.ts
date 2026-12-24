import type { Result } from 'dmg-core';

/**
 * Порт: языковая модель, которая отвечает JSON-объектом. Не вышло — причина
 * одной строкой: без слов разговора, ответа и ключа, потому что идёт в лог.
 */
export type LanguageModel = {
  /** Имя модели: остаётся у записи. */
  readonly name: string;
  askJson(instructions: string, text: string): Promise<Result<unknown, string>>;
};
