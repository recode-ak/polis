import type { Told } from '../deeds/place-deeds';
import type { NearestMark } from '../reporting-mark/nearest-mark';
import type { EntryRef, SummaryWords } from './day-summary.state';
import { openBlockers, rankedBlockers } from './summary-blockers';
import {
  type DayRecord,
  isGeneral,
  type Place,
  type PlaceRef,
  PlaceTree,
  placeIdOf,
} from './summary-place';
import { cutAt, lineOf } from './summary-text';

/** Общий отчёт приложения; два за промежуток — вместе. */
const MAX_TEXT = 4000;
/** Строк о людях из него, и знаков в каждой. */
const MAX_PEOPLE = 50;
const MAX_PERSON = 500;
/** Рассказов о том, что внутри помеченного: строк, и знаков в каждой. */
const MAX_LINES = 10;
const MAX_LINE = 200;

/**
 * Рассказ о месте; `made: list` — собран построчно из нескольких: в строке
 * компании видна первая.
 */
export type Story = Told & SummaryWords;

/** Из чего рассказы: записи и метки одного промежутка. */
type Sent = {
  readonly places: readonly Place[];
  readonly records: readonly DayRecord[];
  readonly marks: Pick<NearestMark, 'of'>;
  /** Закрыто ли место к концу промежутка. */
  readonly isOver: (place: Place) => boolean;
};
/** Рассказ для того, кто собирает из нескольких, и о чём он. */
type Named = { readonly name: string; readonly story: Story };

/**
 * Что прислали приложения: рассказ о месте и есть его итог. В помеченное за
 * записями людей не ходим, и нет общего рассказа — он складывается из
 * присланного о том, что внутри.
 */
export class AppStories {
  private readonly tree: PlaceTree;
  private readonly records: readonly DayRecord[];
  private readonly recordsAt: ReadonlyMap<string, readonly DayRecord[]>;
  /** Общие отчёты по местам. */
  private readonly general: ReadonlyMap<string, readonly DayRecord[]>;

  constructor(private readonly sent: Sent) {
    this.tree = new PlaceTree(sent.places);
    this.records = sent.records.toSorted(
      (a, b) => a.at - b.at || Number(a.id > b.id) - Number(a.id < b.id),
    );
    this.recordsAt = Map.groupBy(this.records, placeIdOf);
    this.general = Map.groupBy(this.records.filter(isGeneral), placeIdOf);
  }

  /** Место → рассказ о нём; не рассказали — места нет. */
  all(): ReadonlyMap<string, Story> {
    const found = this.sent.places.flatMap((place) => {
      const story = this.of(place);
      return story ? [[placeIdOf(place), story] as const] : [];
    });
    return new Map(found);
  }

  /** О дне уже рассказали: здесь, в цели над этой или в её полисе. */
  isCovered(place: Place): boolean {
    return this.tree
      .upToPolis(place)
      .some((one) => this.general.has(placeIdOf(one)));
  }

  /**
   * Записи, вошедшие в итог места и в итоги под ним. Под рассказом — только
   * того же приложения, в помеченном — только рассказы о самих делах.
   */
  entered(place: Place): EntryRef[] {
    return this.enteredIn(place).map(({ kind, id }) => ({ kind, id }));
  }

  /** Сумма названного; не назвал никто — её и нет, а не ноль. */
  minutes(place: Place): number | undefined {
    const named = this.enteredIn(place).flatMap((record) => {
      const top = this.coverOf(record, place);
      // Рассказ о месте уже покрывает и рассказы о том, что под ним.
      const isCounted = top
        ? isGeneral(record) && placeIdOf(record) === placeIdOf(top)
        : record.gone !== undefined;
      return isCounted ? (record.minutes ?? []) : [];
    });
    return named.length > 0 ? named.reduce((sum, one) => sum + one) : undefined;
  }

  private enteredIn(place: Place): DayRecord[] {
    const isAlone = this.general.has(placeIdOf(place));
    return this.records.filter((record) => {
      if (!this.tree.holds(place, record, isAlone)) return false;
      const top = this.coverOf(record, place);
      if (top) return this.appsAt(top).has(record.app);
      return !this.isMarked(record) || record.gone !== undefined;
    });
  }

  /** Самое верхнее место над записью, о котором рассказали, не выше этого. */
  private coverOf(record: DayRecord, place: Place): Place | undefined {
    const line = this.tree.lineOf(record);
    const top = line.findIndex((one) => placeIdOf(one) === placeIdOf(place));
    return line
      .slice(0, top < 0 ? line.length : top + 1)
      .findLast((one) => this.general.has(placeIdOf(one)));
  }

  private appsAt(place: Place): ReadonlySet<string | undefined> {
    const reports = this.general.get(placeIdOf(place)) ?? [];
    return new Set(reports.map(({ app }) => app));
  }

  private of(place: Place): Story | undefined {
    const told = this.told(place);
    if (told || !this.isMarked(place) || this.isCovered(place)) return told;
    return this.gathered(place);
  }

  /**
   * Помехи людей видны, хотя сами записи не вошли, — кроме помеченного и
   * закрытого.
   */
  private told(place: Place): Story | undefined {
    const reports = this.general.get(placeIdOf(place));
    if (!reports) return undefined;
    const lines = new Map<string, string>();
    for (const { personId, text = '' } of reports.flatMap(
      ({ people = [] }) => people,
    )) {
      const before = lines.get(personId);
      const both = before ? `${before}; ${text}` : text;
      lines.set(personId, lineOf(both, MAX_PERSON));
    }
    const people = [...lines].map(([personId, text]) => ({ personId, text }));
    const blocking = this.records.filter(
      (one) =>
        this.tree.holds(place, one, true) &&
        !this.isMarked(one) &&
        !this.tree.lineOf(one).some(this.sent.isOver),
    );
    return {
      text: cutAt(reports.map(({ text }) => text).join('\n\n'), MAX_TEXT),
      ...{ made: 'app', alone: true },
      // У компании сделанное — командой, без людей.
      people: place.kind === 'company' ? [] : people.slice(0, MAX_PEOPLE),
      blockers: rankedBlockers(openBlockers(blocking)),
    };
  }

  /** Помечено, общего рассказа нет: один — как есть, несколько — построчно. */
  private gathered(place: Place): Story | undefined {
    const gone = (this.recordsAt.get(placeIdOf(place)) ?? []).flatMap(
      ({ gone: name, text }): Named[] =>
        name === undefined ? [] : [{ name, story: { ...BARE, text } }],
    );
    const inside = this.below(place).flatMap((one): Named[] => {
      const story = this.of(one);
      return story ? [{ name: one.name, story }] : [];
    });
    const all = [...gone, ...inside];
    const [only, ...more] = all;
    if (!only) return undefined;
    if (more.length === 0) {
      const { text, made } = only.story;
      return { ...BARE, text, made };
    }
    const lines = all
      .slice(0, MAX_LINES)
      .map(({ name, story }) => lineOf(`${name}: ${story.text}`, MAX_LINE));
    const rest = all.length - lines.length;
    if (rest > 0) lines.push(`И ещё ${rest}`);
    return { ...BARE, text: lines.join('\n'), made: 'list' };
  }

  /** Что внутри места: о рассказанном говорит оно, но не о полисах в нём. */
  private below(place: Place): Place[] {
    return this.tree
      .children(place)
      .flatMap((one) => [
        one,
        ...(this.general.has(placeIdOf(one))
          ? this.below(one).filter(({ kind }) => kind !== 'goal')
          : []),
      ]);
  }

  private isMarked(place: PlaceRef): boolean {
    return this.sent.marks.of(place) !== undefined;
  }
}

/** Из присланного внутри ни людей, ни помех выше не берём. */
const BARE = { made: 'app' as const, people: [], blockers: [] };
