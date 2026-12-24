import { F, type Timestamp } from 'dmg-core';
import * as v from 'valibot';
import { type Span, Spans } from './spans';
import type { ReplySpan, WorkAr } from './work.ar';

/** Промежуток: `from` входит, `to` — нет; граница не названа — её нет. */
export type Period = { readonly from?: Timestamp; readonly to?: Timestamp };

/** Сколько времени ушло — у проекта, у записи и у скрытого одинаково. */
export const TimeVo = v.object({
  human: F.int(
    'Время человека, миллисекунды: от его реплики до следующей в той же сессии, но не дольше 15 минут. Две сессии разом у одного человека не удваивают его, время разных людей складывается. Единственная реплика сессии времени не даёт: так выглядит и окно, которое открыл агент',
  ),
  replies: F.int(
    'Сколько реплик дали это время: считаются начатые в промежутке',
  ),
  remote: F.int(
    'Сколько из времени человека он отвечал удалённо, через канал связи, миллисекунды',
  ),
  shared: F.int(
    'Сколько из времени человека записано и другому проекту polis: он вёл оба разом, миллисекунды. О работе вне polis система не знает',
  ),
  agents: F.int(
    'Время агентов без человека, миллисекунды: работал хоть один, а времени человека в проекте не было. Ожидание дольше 15 минут не считается',
  ),
});

export type TimeVo = v.InferOutput<typeof TimeVo>;

/** Время этих записей; `elsewhere` — записи тех же людей в других проектах. */
export class WorkTime {
  private readonly period: Span;

  constructor(
    private readonly works: readonly WorkAr[],
    private readonly elsewhere: readonly WorkAr[],
    { from = 0, to = Number.POSITIVE_INFINITY }: Period,
  ) {
    this.period = { from, to };
  }

  measure(): TimeVo {
    const { from, to } = this.period;
    const people = [...Map.groupBy(this.works, ({ personId }) => personId)].map(
      ([personId, works]) => this.ofPerson(personId, works),
    );
    const replies = repliesOf(this.works);
    const running = this.cut(this.works.flatMap((work) => work.turns()));
    return {
      human: sum(people.map(({ human }) => human)),
      // Час реплики мог начаться и раньше промежутка: считается она в своём.
      replies: replies.filter((one) => one.from >= from && one.from < to)
        .length,
      remote: sum(people.map(({ remote }) => remote)),
      shared: sum(people.map(({ shared }) => shared)),
      agents: running.minus(Spans.of(replies)).total,
    };
  }

  private ofPerson(personId: string, works: readonly WorkAr[]) {
    const replies = repliesOf(works);
    const human = this.cut(replies);
    const theirs = this.elsewhere.filter((work) => work.isBy(personId));
    return {
      human: human.total,
      remote: this.cut(replies.filter(({ remote }) => remote)).total,
      shared: human.within(Spans.of(repliesOf(theirs))).total,
    };
  }

  private cut(spans: readonly Span[]): Spans {
    return Spans.of(spans).within(Spans.of([this.period]));
  }
}

const repliesOf = (works: readonly WorkAr[]): readonly ReplySpan[] =>
  works.flatMap((work) => work.replies());

const sum = (parts: readonly number[]) =>
  parts.reduce((total, part) => total + part, 0);
