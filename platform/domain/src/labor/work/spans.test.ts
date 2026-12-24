import { describe, expect, it } from 'bun:test';
import { type Span, Spans } from './spans';

/** `[1, 3]` — с 1 по 3. */
const spans = (...list: [number, number][]) =>
  Spans.of(list.map(([from, to]): Span => ({ from, to })));

describe('Spans', () => {
  it('сумма — по объединению: общее один раз, вложенное и стык не мешают', () => {
    expect(spans().total).toBe(0);
    expect(spans([5, 8], [1, 3]).total).toBe(5);
    expect(spans([1, 5], [3, 8]).total).toBe(7);
    expect(spans([1, 9], [3, 4], [5, 6]).total).toBe(8);
    expect(spans([1, 3], [3, 5]).total).toBe(4);
    expect(spans([3, 3], [5, 4]).total).toBe(0);
  });

  it('вычитание режет, съедает с краёв и целиком', () => {
    const day = spans([0, 10], [20, 30]);
    expect(day.minus(spans([3, 5])).total).toBe(18);
    expect(day.minus(spans([5, 25])).total).toBe(10);
    expect(day.minus(spans([2, 3], [4, 6], [22, 23])).total).toBe(16);
    expect(day.minus(spans([0, 40])).total).toBe(0);
    expect(day.minus(spans([10, 20])).total).toBe(20);
    expect(day.minus(spans()).total).toBe(20);
  });

  it('пересечение — только общее', () => {
    const day = spans([0, 10], [20, 30]);
    expect(day.within(spans([5, 25])).total).toBe(10);
    expect(day.within(spans([10, 20])).total).toBe(0);
    const open = { from: 25, to: Number.POSITIVE_INFINITY };
    expect(day.within(Spans.of([open])).total).toBe(5);
  });
});
