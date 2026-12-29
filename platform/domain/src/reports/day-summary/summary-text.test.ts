import { describe, expect, it } from 'bun:test';
import { firstWithin } from './summary-text';

describe('firstWithin', () => {
  /** Каждая в JSON — четыре знака, с кавычками. */
  const items = ['аб', 'вг', 'де'];

  it('впритык — ещё помещается, на знак меньше — уже нет', () => {
    expect(firstWithin(items, 12)).toEqual(items);
    expect(firstWithin(items, 11)).toEqual(['аб', 'вг']);
  });

  it('не влезла и первая — ни одной', () => {
    expect(firstWithin(items, 3)).toEqual([]);
  });
});
