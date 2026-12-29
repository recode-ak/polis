import { err, ok, type Result } from 'dmg-core';
import { clockAt } from '../company-day/summary-time';
import type {
  Blocker,
  ComposedSummary,
  EntryRef,
  PersonLine,
} from './day-summary.state';
import { judgedBlockers } from './summary-blockers';
import {
  SUMMARY_LIMITS as LIMITS,
  PEOPLE_LIMITS,
} from './summary-instructions';
import type { DayRecord, Place, PlaceTree } from './summary-place';
import { cleanOf, fieldsOf, itemsOf, lineOf, wholeOf } from './summary-text';

/** Из чего складывается итог: своя запись или готовый итог снизу. */
export type Material = {
  readonly text: string;
  readonly people: readonly PersonLine[];
  readonly entered: readonly EntryRef[];
  /** Своя запись; у итога снизу — от кого он. */
  readonly record?: DayRecord | undefined;
  readonly from?: string | undefined;
};

/** Что ещё нужно модели, чтобы понять место и проверить помехи. */
export type Around = {
  readonly tree: PlaceTree;
  readonly timeZone: string;
  readonly blockers: readonly Blocker[];
  /** Записи изнутри, по порядку: о помехе и устаревшем скажут и они. */
  readonly later: readonly DayRecord[];
};

/** Сколько первых поместится в столько знаков. */
function within<T>(items: readonly T[], max: number): T[] {
  let left = max;
  const over = items.findIndex((item) => {
    left -= JSON.stringify(item).length;
    return left < 0;
  });
  return over < 0 ? [...items] : items.slice(0, over);
}

/**
 * Вопрос модели об одном месте и разбор ответа. Люди в посылке — метками «Ч1»:
 * ни имён, ни id. Не поместившееся в итог не входит и видно как не вошедшее.
 */
export class SummaryQuestion {
  readonly text: string;
  private readonly peopleLimit: number;
  private readonly taken: readonly Material[];
  /** Люди под метками, по порядку. */
  private readonly ids: readonly string[];
  private readonly blockers: readonly Blocker[];
  private readonly asked: number;
  /** Записи под номерами «З». */
  private readonly proofs: readonly DayRecord[];

  constructor(
    place: Place,
    materials: readonly Material[],
    { tree, timeZone, blockers, later }: Around,
  ) {
    this.peopleLimit = PEOPLE_LIMITS[place.kind];
    this.blockers = blockers;
    this.taken = materials.slice(0, Math.floor(LIMITS.sent / LIMITS.least));
    const max = Math.floor(LIMITS.sent / this.taken.length);
    const numbered = this.taken.map((material) => {
      const lines = this.linesOf(material, Math.floor(max / 2));
      const room = max - lines.reduce((n, p) => n + (p.text?.length ?? 0), 0);
      return { ...material, lines, text: lineOf(material.text, room) };
    });
    this.ids = [
      ...new Set(numbered.flatMap(({ lines }) => lines.map((p) => p.personId))),
    ];
    const who = (id: string) => `Ч${this.ids.indexOf(id) + 1}`;
    const clock = (at: number) => clockAt(at, timeZone);
    const own = numbered.flatMap(({ record, ...material }) =>
      record ? [{ record, ...material }] : [],
    );
    // Первые в показе проверяем первыми; не поместившиеся покажем как есть.
    const asked = within(
      blockers.map((b, i) => ({
        ...{ no: `П${i + 1}`, at: clock(b.at), where: tree.nameOf(b) },
        ...{ topic: b.topic, text: lineOf(b.text, 200) },
      })),
      LIMITS.checks,
    );
    this.asked = asked.length;
    // Поздние вернее снимают помеху и правят устаревшее: они и нужны.
    const checking = within(
      later.toReversed().map((r) => ({
        ...{ at: clock(r.at), where: tree.nameOf(r), topic: r.topic },
        text: lineOf(r.text, 200),
      })),
      LIMITS.checks,
    ).toReversed();
    this.proofs = [
      ...own.map(({ record }) => record),
      ...later.slice(later.length - checking.length),
    ];
    const { kind, name, result = '' } = place;
    const above = tree.above(place).map(({ name }) => name);
    this.text = JSON.stringify({
      place: {
        ...{ kind, name, within: above, result: lineOf(result, 500) },
        peopleLimit: this.peopleLimit * LIMITS.asked,
      },
      records: own.map(({ lines, text, record: { topic, at } }, i) => ({
        ...{ no: `З${i + 1}`, at: clock(at) },
        ...{ who: lines.map((p) => who(p.personId)), topic, text },
      })),
      inside: numbered
        .filter(({ from }) => from !== undefined)
        .map(({ from, lines, text }) => ({
          ...{ name: from, text },
          people: lines.map((p) => ({ who: who(p.personId), text: p.text })),
        })),
      blockers: asked,
      later: checking.map((r, i) => ({ no: `З${own.length + i + 1}`, ...r })),
    });
  }

  /** Ответ модели → слова итога. В причине отказа слов ответа нет: она идёт в лог. */
  read(answer: unknown): Result<ComposedSummary, string> {
    const { text: said, people, drop } = fieldsOf(answer);
    const text =
      typeof said === 'string'
        ? wholeOf(cleanOf(said, this.text), LIMITS.text)
        : '';
    if (!text) return err('не по схеме: text');
    if (this.ids.length > 0 && !Array.isArray(people)) {
      return err('не по схеме: people');
    }
    const { blockers, asked, proofs } = this;
    return ok({
      ...{ text, made: 'model', people: this.peopleFrom(people) },
      blockers: judgedBlockers(drop, { blockers, asked, proofs }),
      entered: this.taken.flatMap(({ entered }) => entered),
    });
  }

  /** Строкам о людях — не больше этого, и только целиком. */
  private linesOf({ people }: Material, max: number): PersonLine[] {
    let left = max;
    return people.filter(({ text = '' }) => {
      left -= text.length + 10;
      return this.peopleLimit > 0 && left >= 0;
    });
  }

  /** Названный, кого в посылке не было, отбрасывается. */
  private peopleFrom(said: unknown): PersonLine[] {
    const lines = new Map<string, string>();
    for (const { who, text } of itemsOf(said)) {
      const id = this.ids[Number(String(who).replace(/^Ч/, '')) - 1];
      if (!id || lines.has(id) || typeof text !== 'string') continue;
      const words = wholeOf(cleanOf(text, this.text), this.peopleLimit);
      if (words) lines.set(id, words);
    }
    return this.ids.flatMap((personId) => {
      const text = lines.get(personId);
      return text ? [{ personId, text }] : [];
    });
  }
}
