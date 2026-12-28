import type { Result } from 'dmg-core';
import type { NearestMark } from '../reporting-mark/nearest-mark';
import type { ComposedSummary, PersonLine } from './day-summary.state';
import { openBlockers, rankedBlockers } from './summary-blockers';
import { SUMMARY_LIMITS as LIMITS } from './summary-instructions';
import {
  type DayRecord,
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

type Reports = readonly [DayRecord, ...DayRecord[]];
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
    const isGeneral = ({ app, personId }: DayRecord) => app && !personId;
    this.general = Map.groupBy(this.records.filter(isGeneral), placeIdOf);
  }

  /** Уровни снизу вверх: выше берут, что записано ниже. */
  get levels(): Place[][] {
    return this.tree.levels();
  }

  /** Метки на этот миг: составленного раньше они не меняют. */
  mark(marks: Marks): void {
    this.marks = marks;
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
   * Чем составить итог места; нет — уже записан, ждёт нижних или сказать
   * нечего. Звать ли модель, решается только здесь.
   */
  draft(place: Place): Draft | undefined {
    if (this.done.has(placeIdOf(place))) return undefined;
    const [first, ...others] = this.general.get(placeIdOf(place)) ?? [];
    if (first) return this.told(place, [first, ...others]);
    if (this.isCovered(place)) return undefined;

    const inside = this.below(place);
    if (inside.some((one) => this.waiting.has(placeIdOf(one)))) {
      this.wait(place);
      return undefined;
    }
    const ready = inside.flatMap(({ name, ...one }) => {
      const summary = this.done.get(placeIdOf(one));
      return summary && summary.made !== 'none' ? [{ name, summary }] : [];
    });
    if (this.isMarked(place)) return this.sent(place, ready);

    const own = this.records.filter(
      (r) => placeIdOf(r) === placeIdOf(place) && !r.app,
    );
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
      const summary = { text, made, people, blockers, entered: [...entered] };
      return { place, summary };
    }
    return this.asked(place, materials, blockers);
  }

  /** Помечено, общего отчёта нет: присланное о целях и полисах внутри. */
  private sent(place: Place, inside: readonly Ready[]): Draft | undefined {
    // Метку поставили посреди сборки — внизу бывает уже записанное о людях.
    const said = new Set(this.records.flatMap((r) => (r.app ? [] : [r.id])));
    const ready = inside.filter(
      ({ summary }) => !summary.entered.some(({ id }) => said.has(id)),
    );
    const [only, ...more] = ready;
    const bare = { people: [], blockers: [] };
    if (only && more.length > 0) {
      return { place, summary: { ...bare, ...listOf(ready.map(materialOf)) } };
    }
    if (only) {
      const { text, made, entered } = only.summary;
      return { place, summary: { ...bare, text, made, entered } };
    }
    return this.marks?.isHere(place) && !place.closed
      ? {
          place,
          summary: { ...bare, text: NO_DATA, made: 'none', entered: [] },
        }
      : undefined;
  }

  private asked(
    place: Place,
    materials: readonly Material[],
    blockers: ComposedSummary['blockers'],
  ): Draft {
    const { tree, timeZone } = this;
    // И «не вошедшие» под рассказом приложения: о помехе скажут и они.
    const later = this.records.filter(
      (r) =>
        !r.app &&
        !this.isMarked(r) &&
        placeIdOf(r) !== placeIdOf(place) &&
        tree.holds(place, r, false),
    );
    const around = { tree, timeZone, blockers, later };
    const question = new SummaryQuestion(place, materials, around);
    return {
      ...{ place, question: question.text },
      read: (said) => (said.ok ? question.read(said.value) : said),
      listed: { ...listOf(materials), people: [], blockers },
    };
  }

  /**
   * Рассказало приложение: его слова и есть итог места и целей в нём. Вошли
   * записи этого приложения; помехи людей видны, хотя сами записи не вошли, —
   * кроме помех из помеченного.
   */
  private told(place: Place, reports: Reports): Draft {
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
      place,
      summary: {
        ...{ text: cutAt(text, LIMITS.app), made: 'app', alone: true },
        people: peopleAt(place, people).slice(0, LIMITS.people),
        blockers: rankedBlockers(
          openBlockers(inside.filter((r) => !this.isMarked(r))),
        ),
        entered: inside
          .filter(({ app }) => apps.has(app))
          .map(({ kind, id }) => ({ kind, id })),
      },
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
