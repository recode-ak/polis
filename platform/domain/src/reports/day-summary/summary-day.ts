import { ok, type Result } from 'dmg-core';
import type { NearestMark } from '../reporting-mark/nearest-mark';
import type { ComposedSummary, PersonLine } from './day-summary.state';
import { openBlockers, rankedBlockers } from './summary-blockers';
import { SUMMARY_LIMITS as LIMITS } from './summary-instructions';
import {
  type DayRecord,
  isGeneral,
  type Place,
  type PlaceRef,
  PlaceTree,
  placeIdOf,
} from './summary-place';
import { type Material, SummaryQuestion } from './summary-question';
import { cutAt, lineOf } from './summary-text';

/** Итог места: либо готов без модели, либо сперва вопрос ей. */
export type Draft =
  | { readonly place: Place; readonly summary: ComposedSummary }
  | {
      readonly place: Place;
      readonly question: string;
      /** Ответ модели → итог; не вышло — причина, без слов. */
      readonly read: (
        said: Result<unknown, string>,
      ) => Result<ComposedSummary, string>;
      /** Перечень кодом: ждать модель больше нельзя. */
      readonly listed: ComposedSummary;
    };

type Marks = Pick<NearestMark, 'of' | 'isHere'>;
/** Готовый итог снизу и чей он. */
type Ready = { readonly name: string; readonly summary: ComposedSummary };

const NO_DATA = 'Данных нет';

/**
 * Итоги одного промежутка, снизу вверх. Сам никого не спрашивает и ничего не
 * пишет: отдаёт черновики по одному месту, а ему называют, что записано
 * (`keep`) и где ждут модель (`wait`).
 */
export class SummaryDay {
  private readonly tree: PlaceTree;
  private readonly records: readonly DayRecord[];
  private readonly recordsAt: ReadonlyMap<string, readonly DayRecord[]>;
  /** Общие отчёты приложений по местам: они и есть итог. */
  private readonly general: ReadonlyMap<string, readonly DayRecord[]>;
  private readonly done = new Map<string, ComposedSummary>();
  private readonly waiting = new Set<string>();
  private marks: Marks | undefined;

  constructor(
    places: readonly Place[],
    records: readonly DayRecord[],
    private readonly timeZone: string,
  ) {
    this.tree = new PlaceTree(places);
    this.records = records.toSorted(
      (a, b) => a.at - b.at || Number(a.id > b.id) - Number(a.id < b.id),
    );
    this.recordsAt = Map.groupBy(this.records, placeIdOf);
    this.general = Map.groupBy(this.records.filter(isGeneral), placeIdOf);
  }

  /** Уровни снизу вверх: выше берут, что записано ниже. */
  get levels(): Place[][] {
    return this.tree.levels();
  }

  /** Метки на этот миг: записанного раньше они не меняют. */
  mark(marks: Marks): void {
    this.marks = marks;
  }

  /** Что помечено в месте и под ним: иначе — и посылка о нём была бы иной. */
  markedIn(place: Place): string {
    const marked = this.tree.within(place).filter((p) => this.isMarked(p));
    return marked.map(placeIdOf).join();
  }

  /** Модели не дождались нигде: собрано всё. */
  get isComplete(): boolean {
    return this.waiting.size === 0;
  }

  /** Итог записан, сейчас или прошлым проходом: выше берут его. */
  keep(place: PlaceRef, summary: ComposedSummary): void {
    this.done.set(placeIdOf(place), summary);
  }

  /** Итога пока нет: ждут и все, кто над ним. */
  wait(place: PlaceRef): void {
    this.waiting.add(placeIdOf(place));
  }

  /**
   * Черновики уровня, пока не набралось столько вопросов модели: до остальных
   * дойдёт следующий заход, а метки к нему могут смениться.
   */
  drafts(level: readonly Place[], atOnce: number): Draft[] {
    const found: Draft[] = [];
    let questions = 0;
    for (const place of level) {
      if (questions === atOnce) break;
      const draft = this.draft(place);
      if (!draft) continue;
      if ('question' in draft) questions += 1;
      found.push(draft);
    }
    return found;
  }

  /**
   * Чем составить итог места; нет — уже записан, ждёт модель или нижних либо
   * сказать нечего. Звать ли модель, решается только здесь.
   */
  draft(place: Place): Draft | undefined {
    const id = placeIdOf(place);
    if (this.done.has(id) || this.waiting.has(id)) return undefined;
    const told = this.told(place);
    if (told) return { place, summary: told };
    if (this.isCovered(place)) return undefined;

    const inside = this.below(place);
    if (inside.some((one) => this.waiting.has(placeIdOf(one)))) {
      this.wait(place);
      return undefined;
    }
    if (this.isMarked(place)) {
      const summary = this.sent(place) ?? this.noData(place);
      return summary && { place, summary };
    }
    const ready = [...this.goneFrom(place), ...this.readyIn(inside)];
    const minutes = minutesOf(ready.map(({ summary }) => summary));

    const own = (this.recordsAt.get(id) ?? []).filter(({ app }) => !app);
    const blockers = rankedBlockers([
      ...openBlockers(own),
      ...ready.flatMap(({ summary }) => summary.blockers),
    ]);
    const materials: Material[] = [
      ...own.map((record) => {
        const { kind, id, text, personId } = record;
        const people = personId ? [{ personId }] : [];
        return { text, people, entered: [{ kind, id }], record };
      }),
      ...ready.map(materialOf),
    ];
    const [only, ...more] = materials;
    if (!only) return undefined;
    if (more.length === 0 && [...only.text].length <= LIMITS.asIs) {
      const made = ready[0]?.summary.made ?? 'record';
      const { text, entered } = only;
      const people = peopleAt(place, only.people);
      const said = { text, made, people, entered: [...entered] };
      return { place, summary: { ...said, blockers, minutes } };
    }
    return this.asked(place, materials, { blockers, minutes });
  }

  /** Рассказы приложений о целях, которых здесь больше нет. */
  private goneFrom(place: Place): Ready[] {
    const records = this.recordsAt.get(placeIdOf(place)) ?? [];
    return records.flatMap(({ gone, kind, id, text, minutes }) => {
      if (gone === undefined) return [];
      const said = { text, made: 'app' as const, alone: true as const };
      const entered = [{ kind, id }];
      const summary = { ...said, people: [], blockers: [], entered, minutes };
      return [{ name: gone, summary }];
    });
  }

  /** Итоги этих мест, какими их берёт уровень выше. */
  private readyIn(places: readonly Place[]): Ready[] {
    return places.flatMap((place) => {
      const summary = this.upward(place);
      return summary ? [{ name: place.name, summary }] : [];
    });
  }

  /**
   * Итог места для тех, кто над ним. Помечено сейчас — только присланное
   * приложением, даже если записанный итог собран раньше метки, из записей.
   */
  private upward(place: Place): ComposedSummary | undefined {
    const summary = this.done.get(placeIdOf(place));
    if (!summary || summary.made === 'none') return undefined;
    if (!this.isMarked(place)) {
      // Пометить могли и вложенное, когда этот итог уже собран.
      const blockers = summary.blockers.filter((b) => !this.isMarked(b));
      return { ...summary, blockers };
    }
    return summary.made === 'app'
      ? { ...summary, blockers: [] }
      : (this.told(place) ?? this.sent(place));
  }

  /** Помечено, общего отчёта нет: присланное о целях и полисах внутри. */
  private sent(place: Place): ComposedSummary | undefined {
    const below = this.readyIn(this.below(place));
    const ready = [...this.goneFrom(place), ...below];
    const [only, ...more] = ready;
    if (!only) return undefined;
    const { text, made, entered } = only.summary;
    return {
      ...(more.length > 0
        ? listOf(ready.map(materialOf))
        : { text, made, entered }),
      ...{ people: [], blockers: [] },
      minutes: minutesOf(ready.map(({ summary }) => summary)),
    };
  }

  /** Не прислали ничего: говорит об этом место, где стоит сама метка. */
  private noData(place: Place): ComposedSummary | undefined {
    if (!this.marks?.isHere(place) || place.closed) return undefined;
    const bare = { people: [], blockers: [], entered: [] };
    return { ...bare, text: NO_DATA, made: 'none' };
  }

  private asked(
    place: Place,
    materials: readonly Material[],
    // Их считает код: ни вопрос, ни ответ модели минут не называют.
    counted: Pick<ComposedSummary, 'blockers' | 'minutes'>,
  ): Draft {
    const { blockers } = counted;
    const { tree, timeZone } = this;
    // И «не вошедшие» под рассказом приложения: о помехе скажут и они.
    const later = this.records.filter(
      (r) =>
        !r.app &&
        placeIdOf(r) !== placeIdOf(place) &&
        tree.holds(place, r, false) &&
        !this.isMarked(r),
    );
    const around = { tree, timeZone, blockers, later };
    const question = new SummaryQuestion(place, materials, around);
    return {
      ...{ place, question: question.text },
      read: (said) => {
        const res = said.ok ? question.read(said.value) : said;
        return res.ok ? ok({ ...res.value, minutes: counted.minutes }) : res;
      },
      listed: { ...listOf(materials), people: [], ...counted },
    };
  }

  /**
   * Рассказало приложение: его слова и есть итог места и целей в нём. Вошли
   * записи этого приложения; помехи людей видны, хотя сами записи не вошли, —
   * кроме помех из помеченного.
   */
  private told(place: Place): ComposedSummary | undefined {
    const reports = this.general.get(placeIdOf(place));
    if (!reports) return undefined;
    const inside = this.records.filter((r) => this.tree.holds(place, r, true));
    const apps = new Set(reports.map(({ app }) => app));
    const lines = new Map<string, string>();
    for (const { personId, text = '' } of reports.flatMap(
      ({ people = [] }) => people,
    )) {
      const before = lines.get(personId);
      const both = before ? `${before}; ${text}` : text;
      lines.set(personId, lineOf(both, LIMITS.person));
    }
    const people = [...lines].map(([personId, text]) => ({ personId, text }));
    const text = reports.map(({ text }) => text).join('\n\n');
    return {
      ...{ text: cutAt(text, LIMITS.app), made: 'app', alone: true },
      people: peopleAt(place, people).slice(0, LIMITS.people),
      blockers: rankedBlockers(
        openBlockers(inside.filter((r) => !this.isMarked(r))),
      ),
      entered: inside
        .filter(({ app }) => apps.has(app))
        .map(({ kind, id }) => ({ kind, id })),
      // Отчёты о целях внутри не прибавляются: общий их уже покрывает.
      minutes: minutesOf(reports),
    };
  }

  /** Внутрь за записями людей не идём: своя метка или внешняя. */
  private isMarked(place: PlaceRef): boolean {
    return this.marks?.of(place) !== undefined;
  }

  /** Записанный итог решает сам: отчёт могли прислать и стереть после него. */
  private isTold(place: PlaceRef): boolean {
    const summary = this.done.get(placeIdOf(place));
    return summary
      ? summary.alone === true
      : this.general.has(placeIdOf(place));
  }

  /** О дне уже рассказало приложение: в цели над этой или в её полисе. */
  private isCovered(place: Place): boolean {
    const [, ...over] = this.tree.upToPolis(place);
    return over.some((one) => this.isTold(one));
  }

  /** Из чего складывается итог: под рассказом приложения — вложенные полисы. */
  private below(place: Place): Place[] {
    return this.tree
      .children(place)
      .flatMap((child) => [
        child,
        ...(this.isTold(child)
          ? this.below(child).filter(({ kind }) => kind !== 'goal')
          : []),
      ]);
  }
}

/** Сложить названное; не назвал никто — нет и суммы, а не ноль. */
const minutesOf = (
  told: readonly { readonly minutes?: number | undefined }[],
): number | undefined => {
  const named = told.flatMap(({ minutes }) => minutes ?? []);
  return named.length > 0 ? named.reduce((sum, one) => sum + one) : undefined;
};

/** У компании сделанное — командой, без людей. */
const peopleAt = ({ kind }: Place, people: readonly PersonLine[]) =>
  kind === 'company' ? [] : [...people];

/** Строки о людях из отчёта приложения выше не идут и модели не уходят. */
const materialOf = ({ name, summary }: Ready): Material => {
  const { text, people, alone, entered } = summary;
  return { from: name, text, entered, people: alone ? [] : people };
};

function listOf(materials: readonly Material[]) {
  const shown = materials
    .slice(0, LIMITS.list)
    .map(({ from, text }) => lineOf(`${from ? `${from}: ` : ''}${text}`, 200));
  const rest = materials.length - shown.length;
  return {
    text: [...shown, ...(rest > 0 ? [`И ещё ${rest}`] : [])].join('\n'),
    made: 'list' as const,
    entered: materials.flatMap(({ entered }) => entered),
  };
}
