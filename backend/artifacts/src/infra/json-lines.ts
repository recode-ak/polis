import type { ReadPart, SessionLine } from '@polis/domain/artifacts';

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
export type Said = Pick<SessionLine, 'reply' | 'answers' | 'actions'>;

/** Работа агента без слов и путей: от строки нужно только время. */
export const NOTHING: Said = { answers: [], actions: [] };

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
