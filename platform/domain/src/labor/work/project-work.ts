import { ComparedName } from '@polis/kernel';
import type { Timestamp } from 'dmg-core';
import { Spans } from './spans';
import type { WorkAr } from './work.ar';
import { type Period, WorkTime } from './work-time';

type Told = NonNullable<ReturnType<WorkAr['told']>>;

/** Движение не старше этого — работа идёт. */
const RUNNING_MS = 15 * 60_000;

/**
 * Тема — имя внутри одной цели: у другой это другая тема. Имя и помеха — от
 * последней записи, записи — новые сверху.
 */
export type ProjectTopic = Pick<Told, 'topic' | 'blocker'> & {
  readonly works: readonly Told['work'][];
};

/**
 * У записи в промежутке есть время или конец. Охватить его краями мало: после
 * дней без сети один кусок покрывает и пустой день.
 */
const isWithin = (
  work: WorkAr,
  { from = 0, to = Number.POSITIVE_INFINITY }: Period,
) => {
  const busy = Spans.of([...work.turns(), ...work.replies()]);
  const isEnded = work.endedAt >= from && work.endedAt < to;
  return isEnded || busy.within(Spans.of([{ from, to }])).total > 0;
};

/**
 * Работа проекта за промежуток, одного или вместе с вложенными. `found` —
 * записи, чей охват его касается, новые сверху; `elsewhere` — записи тех же
 * людей в остальных проектах.
 */
export class ProjectWork {
  private readonly works: readonly WorkAr[];

  constructor(
    found: readonly WorkAr[],
    private readonly elsewhere: readonly WorkAr[],
    private readonly period: Period,
  ) {
    this.works = found.filter((work) => isWithin(work, period));
  }

  /** Всё, что сводка знает из записей; `people` — номера людей. */
  summary() {
    const hidden = this.works.filter(({ isHidden }) => isHidden);
    const { to } = this.period;
    return {
      topics: this.topics(),
      time: this.timeOf(this.works),
      people: [...new Set(this.works.map(({ personId }) => personId))],
      hidden:
        hidden.length > 0
          ? { works: hidden.length, time: this.timeOf(hidden) }
          : undefined,
      late:
        to === undefined
          ? 0
          : this.works.filter((work) => work.isRecordedSince(to)).length,
    };
  }

  /** Последнее движение: ещё не записанное или конец последней записи. */
  static movedAt(
    last: WorkAr | undefined,
    live: { readonly movedAt?: Timestamp },
  ): Timestamp | undefined {
    const moves = [last?.endedAt, live.movedAt].filter(
      (at) => at !== undefined,
    );
    return moves.length > 0 ? Math.max(...moves) : undefined;
  }

  /**
   * Идёт ли: движение видят «Артефакты», или записанная работа кончилась не
   * дальше 15 минут от `at`. В обе стороны: её конец — по часам машины.
   */
  static isRunning(
    last: WorkAr | undefined,
    live: { readonly running: boolean },
    at: Timestamp,
  ): boolean {
    if (live.running) return true;
    return last !== undefined && Math.abs(at - last.endedAt) <= RUNNING_MS;
  }

  private timeOf(works: readonly WorkAr[]) {
    return new WorkTime(works, this.elsewhere, this.period).measure();
  }

  /** Фраза стоит в том промежутке, где работа кончилась. */
  private topics(): readonly ProjectTopic[] {
    const { from = 0, to = Number.POSITIVE_INFINITY } = this.period;
    const topics: (Pick<Told, 'topic' | 'blocker'> & {
      works: Told['work'][];
    })[] = [];
    for (const work of this.works) {
      const told = work.told();
      if (!told || work.endedAt < from || work.endedAt >= to) continue;
      const name = new ComparedName(told.topic);
      const { topic, blocker, work: one } = told;
      const known = topics.find(
        ({ topic, works: [last] }) =>
          last?.projectId === one.projectId && name.isSame(topic),
      );
      if (known) known.works.push(one);
      else topics.push({ topic, blocker, works: [one] });
    }
    return topics;
  }
}
