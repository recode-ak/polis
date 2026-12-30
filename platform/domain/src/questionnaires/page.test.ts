import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import { onPage, PAGE_BYTES, PageFields, pageOf } from './page';

const all = Array.from({ length: 60 }, (_, at) => at);

describe('страница', () => {
  it('без limit — двадцать с начала; offset и limit — откуда и сколько', () => {
    expect(onPage(all, {})).toEqual(all.slice(0, 20));
    expect(onPage(all, { offset: 5, limit: 2 })).toEqual([5, 6]);
    expect(onPage(all, { offset: 60 })).toEqual([]);
  });

  it('next — с чего продолжить; на последней его нет', () => {
    expect(pageOf([1, 2], {}, 5)).toEqual({ items: [1, 2], total: 5, next: 2 });
    const middle = pageOf([3, 4], { offset: 2 }, 5);
    expect(middle).toEqual({ items: [3, 4], total: 5, next: 4 });
    const last = pageOf([5], { offset: 4 }, 5);
    expect(last).toEqual({ items: [5], total: 5 });
    expect('next' in last).toBe(false);
    expect(pageOf([], { offset: 9 }, 5)).toEqual({ items: [], total: 5 });
  });

  it('кончается на мегабайте, но первая строка идёт всегда', () => {
    // Кавычки строки — ещё два байта; кириллица — по два.
    const half = 'я'.repeat(PAGE_BYTES / 4 - 1);
    const fits = pageOf([half, half, 'а'], {}, 3);
    expect(fits.items).toHaveLength(2);
    expect(fits.next).toBe(2);
    const huge = 'я'.repeat(PAGE_BYTES);
    const one = pageOf([huge, 'а'], { offset: 7 }, 9);
    expect(one).toEqual({ items: [huge], total: 9, next: 8 });
  });

  it('offset — от нуля, limit — от одного до пятидесяти, целые', () => {
    const fits = (input: object) => v.is(v.object(PageFields), input);
    for (const input of [{}, { offset: 0, limit: 1 }, { limit: 50 }]) {
      expect(fits(input)).toBe(true);
    }
    for (const input of [
      ...[{ offset: -1 }, { offset: 0.5 }],
      ...[{ limit: 0 }, { limit: 51 }, { limit: 1.5 }],
    ]) {
      expect(fits(input)).toBe(false);
    }
  });
});
