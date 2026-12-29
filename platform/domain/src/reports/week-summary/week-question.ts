import { err, ok, type Result } from 'dmg-core';
import type { Place, PlaceTree } from '../day-summary/summary-place';
import {
  cleanOf,
  fieldsOf,
  firstWithin,
  lineOf,
  wholeOf,
} from '../day-summary/summary-text';
import { judgedWeek, type SummaryOfDay } from './week-blockers';
import { WEEK_LIMITS as LIMITS } from './week-instructions';
import type { WeekBlocker } from './week-summary.state';

/** Неделя, которую прислали о месте внутри. */
export type InsideWeek = {
  readonly id: string;
  readonly name: string;
  readonly text: string;
};
type Material = {
  /** Последний день недели: по нему видно, давно ли о деле молчат. */
  readonly until: string;
  readonly days: readonly SummaryOfDay[];
  readonly inside: readonly InsideWeek[];
  readonly blockers: readonly WeekBlocker[];
};
/** Что сказала модель, и какие присланные недели в посылку поместились. */
export type Retold = {
  readonly text: string;
  readonly blockers: readonly WeekBlocker[];
  readonly weeks: readonly string[];
};

/**
 * Вопрос модели о неделе одного места и разбор ответа. Людей в посылке нет:
 * строки о них есть только в итогах дней, сюда их не берут.
 */
export class WeekQuestion {
  readonly text: string;
  private readonly asked: number;
  private readonly weeks: readonly string[];

  constructor(
    place: Place,
    private readonly material: Material,
    tree: PlaceTree,
  ) {
    const { inside, blockers } = material;
    // Свои дни — целиком, пока их семь: режем то, что прислали о местах внутри.
    const most = Math.floor(LIMITS.sent / material.days.length);
    const days = material.days.map(({ day, text }, i) => ({
      ...{ no: `Д${i + 1}`, day, text: lineOf(text, most) },
    }));
    const room = LIMITS.sent - days.reduce((n, { text }) => n + text.length, 0);
    const taken = inside.slice(0, Math.floor(room / LIMITS.least));
    const max = Math.floor(room / taken.length);
    this.weeks = taken.map(({ id }) => id);
    // Первые в показе проверяем первыми; не поместившиеся покажем как есть.
    const asked = firstWithin(
      blockers.map((b, i) => ({
        ...{ no: `П${i + 1}`, day: b.day, where: tree.nameOf(b) },
        ...{ topic: b.topic, text: lineOf(b.text, LIMITS.blocker) },
      })),
      LIMITS.checks,
    );
    this.asked = asked.length;
    const { kind, name, result = '' } = place;
    const within = tree.above(place).map(({ name }) => name);
    this.text = JSON.stringify({
      place: { kind, name, within, result: lineOf(result, 500) },
      days,
      until: material.until,
      inside: taken.map(({ name, text }) => ({
        ...{ name, text: lineOf(text, max) },
      })),
      blockers: asked,
    });
  }

  /** В причине отказа слов ответа нет: она идёт в лог. */
  read(answer: unknown): Result<Retold, string> {
    const { text: said, drop } = fieldsOf(answer);
    const text =
      typeof said === 'string'
        ? wholeOf(cleanOf(said, this.text), LIMITS.text)
        : '';
    // Осталась от ответа одна точка после вырезанной ссылки — это не отчёт.
    if (!/\p{L}/u.test(text)) return err('не по схеме: text');
    const { blockers, days } = this.material;
    const about = { blockers, asked: this.asked, proofs: days };
    return ok({ text, blockers: judgedWeek(drop, about), weeks: this.weeks });
  }
}
