import { F } from 'dmg-core';
import * as v from 'valibot';
import { bytesOf } from './bytes-of';

/** Сколько строк в странице, если не сказано. */
const PAGE_SIZE = 20;
const PAGE_MAX = 50;
/** Страница кончается и на стольких байтах. */
export const PAGE_BYTES = 1024 * 1024;

/** Поля входа: какую страницу отдать. */
export const PageFields = {
  offset: v.pipe(
    v.optional(v.pipe(F.int('Сколько строк пропустить'), v.minValue(0))),
    v.description('С какой строки: next прошлой страницы; нет — с начала'),
  ),
  limit: v.pipe(
    v.optional(
      v.pipe(F.int('Сколько строк'), v.minValue(1), v.maxValue(PAGE_MAX)),
    ),
    v.description('Сколько строк, не больше 50; нет — 20'),
  ),
};

type PageOf = {
  readonly offset?: number | undefined;
  readonly limit?: number | undefined;
};

/** Ответ страницей; `label` — что в строках и по какому порядку. */
export const pageVo = <S extends v.GenericSchema>(item: S, label: string) =>
  v.object({
    items: v.pipe(v.array(item), v.description(label)),
    total: F.int('Сколько всего подходит, на всех страницах'),
    next: v.pipe(
      v.optional(F.int('С чего продолжить')),
      v.description(
        'offset следующей страницы; нет — это последняя. Страница бывает короче limit: она кончается и на мегабайте',
      ),
    ),
  });

/** Откуда и сколько строк брать, если не сказано иначе. */
export const pageRange = ({ offset = 0, limit = PAGE_SIZE }: PageOf) => ({
  offset,
  limit,
});

/** Строки этой страницы, ещё не мерянные. */
export const onPage = <T>(all: readonly T[], page: PageOf): T[] => {
  const { offset, limit } = pageRange(page);
  return all.slice(offset, offset + limit);
};

/** Страница из готовых строк: лишнее сверх мегабайта уходит на следующую. */
export function pageOf<T>(
  items: readonly T[],
  { offset = 0 }: PageOf,
  total: number,
) {
  let bytes = 0;
  const heavy = items.findIndex((item, at) => {
    bytes += bytesOf(item);
    return at > 0 && bytes > PAGE_BYTES;
  });
  const fits = heavy === -1 ? [...items] : items.slice(0, heavy);
  const next = offset + fits.length;
  return { items: fits, total, ...(next < total && { next }) };
}
