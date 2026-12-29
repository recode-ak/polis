import { type CutVo, TextCleaning } from '@polis/kernel';
import type { TrapWords } from './trap.ar';

/** Слова без паролей, ключей и токенов — и что вырезано. */
export function cleanTrap<T extends Partial<TrapWords> & { why?: string }>(
  said: T,
): { readonly words: T; readonly cut: CutVo[] } {
  const cleaning = new TextCleaning();
  const clean = (value: unknown): unknown => {
    if (typeof value === 'string') return cleaning.clean(value);
    return Array.isArray(value) ? value.map(clean) : value;
  };
  const words = Object.fromEntries(
    Object.entries(said).map(([name, value]) => [name, clean(value)]),
  ) as T;
  return { words, cut: cleaning.cut() };
}
