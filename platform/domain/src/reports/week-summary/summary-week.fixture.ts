import { err, ok, type Result } from 'dmg-core';
import type { EntryRef } from '../day-summary/day-summary.state';
import {
  goal,
  marksOn,
  PAY,
  polis,
  REFUND,
  SITE,
} from '../day-summary/summary-day.fixture';
import { type Place, placeIdOf } from '../day-summary/summary-place';
import { type ComposedWeek, type SentWeek, SummaryWeek } from './summary-week';
import type { SummaryOfDay } from './week-blockers';

/** Понедельник–воскресенье, 11–17 января 2027. */
export const DAYS = Array.from({ length: 7 }, (_, i) => `2027-01-${11 + i}`);
/** Полдень этого дня недели, 1 — понедельник, UTC. */
export const noon = (weekday: number) => Date.UTC(2027, 0, 10 + weekday, 12);

const CO = polis('co', 'company', 'Мастерская');
const DEP = polis('dep', 'department', 'Поддержка', 'co');
export const PLACES: readonly Place[] = [CO, DEP, SITE, PAY, REFUND];
export { CO, DEP, goal, PAY, polis, REFUND, SITE };

const entry = (id: string): EntryRef => ({ kind: 'work', id });

type Blocked = Pick<SummaryOfDay['blockers'][number], 'text'> &
  Partial<SummaryOfDay['blockers'][number]>;

/** Итог дня места; `entered` — номера записей, вошедших в него. */
export function dayOf(
  { polisId, goalId }: Place,
  weekday: number,
  text: string,
  {
    blockers = [],
    entered = [`${goalId ?? polisId}-${weekday}`],
    made = 'model',
  }: {
    readonly blockers?: readonly Blocked[];
    readonly entered?: readonly string[];
    readonly made?: SummaryOfDay['made'];
  } = {},
): SummaryOfDay {
  return {
    ...{ id: `${goalId ?? polisId}/${weekday}`, polisId, goalId, made, text },
    ...{ day: DAYS[weekday - 1] ?? '', to: noon(weekday + 1) },
    entered: entered.map(entry),
    blockers: blockers.map((b) => ({
      ...{ polisId, goalId, at: noon(weekday) },
      ...b,
    })),
  };
}

export const sentWeek = (
  { polisId, goalId }: Place,
  text: string,
  personId?: string,
): SentWeek => ({
  ...{ id: `w-${goalId ?? polisId}`, polisId, goalId, text, personId },
});

/** Что ушло модели о неделе места. */
export type SentWeekQuestion = {
  readonly place: {
    readonly kind: string;
    readonly name: string;
    readonly within: readonly string[];
    readonly result: string;
  };
  readonly days: readonly {
    readonly no: string;
    readonly day: string;
    readonly text: string;
  }[];
  /** Последний день недели. */
  readonly until: string;
  readonly inside: readonly { readonly name: string; readonly text: string }[];
  readonly blockers: readonly {
    readonly no: string;
    readonly day: string;
    readonly where?: string;
    readonly topic?: string;
    readonly text: string;
  }[];
};
type Ask = (sent: SentWeekQuestion) => Result<unknown, string>;

export const retell: Ask = ({ days, inside }) =>
  ok({
    text: [...days, ...inside].map(({ text }) => text).join(' '),
    drop: [],
  });
export const dropping =
  (...drop: readonly (readonly [string, string])[]): Ask =>
  () =>
    ok({
      text: 'Сделали',
      drop: drop.map(([blocker, by]) => ({ blocker, by })),
    });
export const silent: Ask = () => err('нет ответа');

type Told = {
  readonly places?: readonly Place[];
  readonly days: readonly SummaryOfDay[];
  readonly sent?: readonly SentWeek[];
  readonly projects?: ReadonlyMap<string, string>;
  readonly marked?: readonly string[];
  /** Пометили, пока модель отвечала. */
  readonly markedLater?: readonly string[];
  readonly ask?: Ask;
  /** По умолчанию — с моделью; `undefined` — как решено в домене. */
  readonly isRetold?: boolean | undefined;
};

/** Собирает неделю всех мест, как задание, только без хранилища. */
export function gather({
  places = PLACES,
  marked = [],
  markedLater = marked,
  ask = retell,
  ...about
}: Told) {
  const week = new SummaryWeek({
    ...{ places, isRetold: true, until: DAYS[6] ?? '' },
    ...about,
  });
  const mark = (ids: readonly string[]) => {
    const marks = marksOn(places, ids);
    week.mark((place) => marks.of(place) !== undefined);
  };
  const reports = new Map<string, ComposedWeek>();
  const sent = new Map<string, SentWeekQuestion>();
  const raw: string[] = [];
  for (const place of places) {
    mark(marked);
    const draft = week.draft(place);
    if (!draft) continue;
    const id = placeIdOf(place);
    if ('report' in draft) {
      reports.set(id, draft.report);
      continue;
    }
    raw.push(draft.question);
    const question = JSON.parse(draft.question) as SentWeekQuestion;
    sent.set(id, question);
    const said = ask(question);
    mark(markedLater);
    if (!week.isOurs(place)) continue;
    const read = draft.read(said);
    reports.set(id, read.ok ? read.value : draft.listed());
  }
  return { reports, sent, raw };
}
