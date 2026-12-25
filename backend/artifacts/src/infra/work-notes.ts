import type { SaidNote } from '@polis/domain/artifacts';
import * as v from 'valibot';

/**
 * Метка записи агента — её печатает команда `polis work`:
 * `polis-work {"v":1,"at":<мс>,"project":"компания/проект","text":"…"}`.
 */
const MARK = 'polis-work ';

/** Дальше от строки сессии — прочитанный файл или журнал, а не запись. */
const NEAR_MS = 5 * 60_000;

const Mark = v.object({
  v: v.literal(1),
  at: v.number(),
  project: v.string(),
  explicit: v.optional(v.literal(true)),
  stage: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
  text: v.pipe(v.string(), v.trim(), v.minLength(1)),
  blocker: v.optional(v.pipe(v.string(), v.trim())),
});

const parse = v.safeParser(v.pipe(v.string(), v.parseJson(), Mark));

/**
 * Записи агента в выводе инструмента, пришедшем в `at`. Метка — целая строка;
 * не по схеме — обычный вывод.
 */
export function notesIn(output: string, at: number): readonly SaidNote[] {
  if (!output.includes(MARK)) return [];
  return output.split('\n').flatMap((line) => {
    if (!line.startsWith(MARK)) return [];
    const mark = parse(line.slice(MARK.length));
    if (!mark.success) return [];
    const { v: _, at: saidAt, ...note } = mark.output;
    return Math.abs(saidAt - at) <= NEAR_MS ? [note] : [];
  });
}
