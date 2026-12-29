/** Слова, по которым ничего не узнать. */
const STOP_WORDS = new Set(
  [
    'и в во на с со по из к ко о об от до за для при без не ни но а или же ли',
    'что как это его её их все всё так уже через после перед между под над у бы то',
    'the a an of in on to for and or is are be by with from at as it this that',
  ]
    .join(' ')
    .split(' '),
);

/** Грубая основа — начало слова: «расширений» и «расширения» сходятся. */
const STEM_LENGTH = 5;

/** Основы значимых слов: `camelCase` делится, одиночные знаки уходят. */
export function stems(text: string): ReadonlySet<string> {
  const words =
    text
      .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(
    words
      .filter((word) => word.length > 1 && !STOP_WORDS.has(word))
      .map((word) => word.slice(0, STEM_LENGTH)),
  );
}

/** Взаимная схожесть, 0–1 (коэффициент Дайса): лишнее с обеих сторон мешает. */
export function similarity(
  a: ReadonlySet<string>,
  b: ReadonlySet<string>,
): number {
  const size = a.size + b.size;
  return size === 0 ? 0 : (2 * common(a, b)) / size;
}

/** Какая доля слов запроса нашлась, 0–1: лишнее в найденном не мешает. */
export function shareFound(
  query: ReadonlySet<string>,
  text: ReadonlySet<string>,
): number {
  return query.size === 0 ? 0 : common(query, text) / query.size;
}

const common = (a: ReadonlySet<string>, b: ReadonlySet<string>): number =>
  [...a].filter((stem) => b.has(stem)).length;
