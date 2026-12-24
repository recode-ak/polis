import type { Timestamp } from 'dmg-core';

/** Отрезок времени: `from` входит, `to` — нет. */
export type Span = { readonly from: Timestamp; readonly to: Timestamp };

/** Время без повторов: отрезки не пересекаются и идут по порядку. */
export class Spans {
  private constructor(private readonly list: readonly Span[]) {}

  /** Объединение: общее время — один раз. */
  static of(spans: readonly Span[]): Spans {
    const list: { from: Timestamp; to: Timestamp }[] = [];
    for (const { from, to } of spans.toSorted((a, b) => a.from - b.from)) {
      const last = list.at(-1);
      if (last && from <= last.to) last.to = Math.max(last.to, to);
      else if (from < to) list.push({ from, to });
    }
    return new Spans(list);
  }

  /** Сколько всего, мс. */
  get total(): number {
    return this.list.reduce((sum, { from, to }) => sum + to - from, 0);
  }

  minus(other: Spans): Spans {
    let left = this.list;
    for (const cut of other.list) {
      left = left.flatMap(({ from, to }) =>
        [
          { from, to: Math.min(to, cut.from) },
          { from: Math.max(from, cut.to), to },
        ].filter((rest) => rest.from < rest.to),
      );
    }
    return new Spans(left);
  }

  /** Общее с `other`. */
  within(other: Spans): Spans {
    return this.minus(this.minus(other));
  }
}
