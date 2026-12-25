import type {
  PathAction,
  ReadPart,
  SessionLine,
} from '@polis/domain/artifacts';
import { notesIn } from './work-notes';

/** Объект JSON: чего в нём нет или что другого вида, говорит проверка поля. */
export type Json = Readonly<Record<string, unknown>>;

const isJson = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const json = (value: unknown): Json => (isJson(value) ? value : {});
export const text = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

/** Блоки сообщения; строкой — это один блок текста. */
export const blocks = (content: unknown): readonly Json[] => {
  if (typeof content === 'string') return [{ type: 'text', text: content }];
  return Array.isArray(content) ? content.filter(isJson) : [];
};

export const texts = (content: unknown): readonly string[] =>
  blocks(content).flatMap(({ type, text: said }) =>
    type === 'text' && typeof said === 'string' ? [said] : [],
  );

/** Что строка значит для хода; прочее ходу не важно. */
export type Said = Pick<
  SessionLine,
  'reply' | 'answers' | 'actions' | 'elsewhere' | 'notes'
>;

/** Работа агента без слов и путей: от строки нужно только время. */
export const NOTHING: Said = { answers: [], actions: [] };

/** Вывод инструментов: от него нужны только время и записи агента. */
export function outputs(row: Json, words: readonly string[]): Said {
  const at = Date.parse(text(row.timestamp) ?? '');
  const notes = words.flatMap((output) => notesIn(output, at));
  return notes.length > 0 ? { ...NOTHING, notes } : NOTHING;
}

/** Пути вызовов строки; `undefined` — вызов был записью, а не работой. */
export function acted(
  calls: readonly (readonly PathAction[] | undefined)[],
): Pick<Said, 'actions' | 'elsewhere'> {
  const actions = calls.flatMap((paths) => paths ?? []);
  const isElsewhere = calls.some((paths) => paths?.length === 0);
  return isElsewhere ? { actions, elsewhere: true } : { actions };
}

/** Строка файла; не JSON или не объект — `undefined`. */
export function parseLine(raw: string): Json | undefined {
  try {
    const row: unknown = JSON.parse(raw);
    return isJson(row) ? row : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Файл сессии, где строка — JSON. Что строка значит, говорит `said`; номер
 * строки лежит в поле `id`. Каталог запуска — первый названный.
 */
export function readLines(
  content: string,
  id: string,
  said: (row: Json) => Said | undefined,
): ReadPart {
  const lines: SessionLine[] = [];
  const broken: number[] = [];
  let launch: string | undefined;
  let offset = 0;
  // После последнего перевода строки — недописанное: его не берём.
  for (const raw of content.split('\n').slice(0, -1)) {
    const row = raw === '' ? {} : parseLine(raw);
    const found = row && said(row);
    const line = text(row?.[id]);
    const at = Date.parse(text(row?.timestamp) ?? '');
    launch ??= text(row?.cwd);
    if (!row || (found && (!line || Number.isNaN(at)))) broken.push(offset);
    else if (found && line) lines.push({ offset, line, at, ...found });
    offset += Buffer.byteLength(raw) + 1;
  }
  const read = { lines, end: offset, broken };
  return launch === undefined ? read : { ...read, launch };
}
