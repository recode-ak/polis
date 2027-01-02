const LAYOUT = /[\s\p{Cc}\u202a-\u202e\u2066-\u2069]+/gu;

const flat = (text: string): string => text.replace(LAYOUT, ' ').trim();

/** Не длиннее предела, по слову; многоточие говорит, что было дальше. */
export const cutAt = (text: string, max: number): string => {
  const signs = [...text];
  if (signs.length <= max) return text;
  const head = signs.slice(0, max - 1).join('');
  const word = head.search(/\s\S*$/u);
  return `${(word > max / 2 ? head.slice(0, word) : head).trimEnd()}…`;
};

/** То же одной строкой. */
export const lineOf = (text: string, max: number): string =>
  cutAt(flat(text), max);

/**
 * То же целыми предложениями. Одно длинное или первое слишком короткое — по
 * слову: иначе от сказанного почти ничего не останется.
 */
export const wholeOf = (text: string, max: number): string => {
  const said = flat(text);
  if ([...said].length <= max) return said;
  const head = [...said].slice(0, max).join('');
  const ends = [...head.matchAll(/[.!?…][»")]*(?=\s+[«"(]?[\p{Lu}\d]|$)/gu)];
  const last = ends.at(-1);
  const end = last ? last.index + last[0].length : 0;
  return end >= max / 3 ? head.slice(0, end) : cutAt(said, max);
};
