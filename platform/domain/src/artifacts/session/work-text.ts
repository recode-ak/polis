import { err, ok, type Result } from 'dmg-core';
import * as v from 'valibot';
import type { WorkTextVo } from './session.state';

const MAX_TOPIC = 60;
const MAX_LINE = 200;
const MAX_DETAILS = 1000;

/** Пробелы, управляющие знаки и знаки, меняющие направление письма. */
const LAYOUT = /[\s\p{Cc}\u202a-\u202e\u2066-\u2069]+/gu;

/** Одна строка не длиннее предела: из-за длины ответ не отвергаем. */
const line = (max: number) =>
  v.pipe(
    v.string(),
    v.transform((text) => {
      const signs = [...text.replace(LAYOUT, ' ').trim()];
      if (signs.length <= max) return signs.join('');
      return `${signs.slice(0, max - 1).join('')}…`;
    }),
  );
const needed = (max: number) => v.pipe(line(max), v.minLength(1));
const optional = (max: number) => v.nullish(line(max));

const Answer = v.object({
  topic: needed(MAX_TOPIC),
  phrase: needed(MAX_LINE),
  blocker: optional(MAX_LINE),
  details: optional(MAX_DETAILS),
});

/** Ответ модели → текст записи. В отказе — поля, но не значения. */
function from(answer: unknown): Result<WorkTextVo, string> {
  const parsed = v.safeParse(Answer, answer);
  if (!parsed.success) {
    const wrong = Object.keys(Answer.entries).filter((name) =>
      parsed.issues.some(({ path }) => path?.[0]?.key === name),
    );
    return err(['не по схеме', wrong.join(', ')].filter(Boolean).join(': '));
  }
  const { topic, phrase, blocker, details } = parsed.output;
  return ok({
    topic,
    phrase,
    ...(blocker && { blocker }),
    ...(details && { details }),
  });
}

export const WorkText = { from };
