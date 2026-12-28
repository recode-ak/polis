import * as v from 'valibot';

/** Строк на одной странице списка. */
const PAGE = 8;

export const PageNumber = v.pipe(
  v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
  v.description('Страница с нуля; нет — первая'),
);

/** Где мы в списке: для кнопок листания. */
export const PageFields = {
  page: v.pipe(v.number(), v.integer(), v.description('Страница с нуля')),
  last: v.pipe(v.number(), v.integer(), v.description('Последняя страница')),
};

/** Страница списка; за концом — последняя. */
export const pageOf = <T>(all: readonly T[], asked = 0) => {
  const last = Math.max(Math.ceil(all.length / PAGE) - 1, 0);
  const page = Math.min(asked, last);
  return { rows: all.slice(page * PAGE, (page + 1) * PAGE), page, last };
};
