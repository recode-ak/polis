import type { ListDoneWorkUcDef } from '@polis/domain/labor/contract';
import type {
  ListDealsUcDef,
  ListDoneTasksUcDef,
} from '@polis/domain/projects/contract';
import type { ReportAr, ReportEntry } from '@polis/domain/reports';
import { daysIn, type PeopleNames } from '@polis/kernel';
import type { OutputOf } from 'dmg-core';

type DoneTask = OutputOf<typeof ListDoneTasksUcDef>[number];
type DoneWork = OutputOf<typeof ListDoneWorkUcDef>[number];
/** Дело: имя, управляющий полис и стадии. */
export type Deal = OutputOf<typeof ListDealsUcDef>[number];
type Report = ReturnType<ReportAr['details']>;
type Words = NonNullable<Report['words']>;
type Edition = Omit<Words, 'previous'>;

/** Запись, пока люди, полис и цель — идентификаторами. */
export type BareEntry = Omit<Report, 'reportId'> & {
  readonly kind: 'report' | 'task' | 'work';
  readonly id: string;
  readonly task?: { readonly text: string };
  readonly work?: ReportEntry['work'];
};

/** Имена полисов и целей, по id. */
export type PlaceNames = ReadonlyMap<string, string>;

const DAY = 86_400_000;

/**
 * Миги, среди которых эти дни в любом поясе: от UTC он отстоит меньше чем на
 * сутки. Раньше 1970-го мигов нет.
 */
export const around = (from: string, to: string) => ({
  from: Math.max(0, Date.parse(from) - DAY),
  to: Math.max(0, Date.parse(to) + 2 * DAY),
});

export function entryOfReport(report: ReportAr): BareEntry {
  const { reportId, ...said } = report.details();
  return { kind: 'report', id: reportId, ...said };
}

/** `day` — день закрытия в поясе спросившего. */
export function entryOfTask(task: DoneTask, day: string): BareEntry {
  const { taskId, text, polisId, goal, assigneeId, closed } = task;
  const { at, by, words, wordsErasedAt } = closed;
  return {
    ...{ kind: 'task', id: taskId, polisId, goalId: goal?.projectId },
    ...{ day, at, personId: assigneeId, by, app: undefined },
    ...{ task: { text }, words, erasedAt: wordsErasedAt },
  };
}

/**
 * `day` — день конца работы в поясе спросившего. Полиса запись не хранит: он —
 * управляющий делом сейчас.
 */
export function entryOfWork(
  done: DoneWork,
  deal: Deal,
  day: string,
): BareEntry {
  const { workId, personId, endedAt, recordedAt, text, hiddenAt } = done;
  const { projectId, polisId } = deal;
  const stage = deal.stages.find(({ stage }) => stage === done.stage);
  return {
    ...{ kind: 'work', id: workId, polisId, goalId: projectId },
    ...{ day, at: endedAt, personId, by: undefined, app: undefined },
    work: { recordedAt, topic: text?.topic, blocker: text?.blocker, stage },
    words: text && { text: text.phrase, at: recordedAt },
    erasedAt: hiddenAt,
  };
}

/** Сделанное людьми: закрытые поручения и работа по этим делам. */
export type Done = {
  readonly tasks: readonly DoneTask[];
  readonly works: readonly DoneWork[];
  readonly deals: readonly Deal[];
};

/** Сделанное записями, дни — в этом поясе; работа по прочим делам пропадает. */
export function entriesOfDone(
  { tasks, works, deals }: Done,
  timeZone: string,
): BareEntry[] {
  const dayOf = daysIn(timeZone);
  const byId = new Map(deals.map((deal) => [deal.projectId, deal]));
  return [
    ...tasks.map((task) => entryOfTask(task, dayOf(task.closed.at))),
    ...works.flatMap((work) => {
      const deal = byId.get(work.projectId);
      return deal ? [entryOfWork(work, deal, dayOf(work.endedAt))] : [];
    }),
  ];
}

/** День, миг, id: ответ одинаков при каждом вызове. */
export const byDay = (a: BareEntry, b: BareEntry): number =>
  compare(a.day, b.day) || a.at - b.at || compare(a.id, b.id);

const compare = (a: string, b: string) => Number(a > b) - Number(a < b);

/** Все, кого называет запись; повторы возможны. */
export function peopleIn({ personId, by, words }: BareEntry): string[] {
  const editions = words ? [words, ...(words.previous ?? [])] : [];
  const lines = editions.flatMap(({ people = [] }) => people);
  const named = [personId, by].filter((id) => id !== undefined);
  return [...named, ...lines.map((line) => line.personId)];
}

/** Запись для ответа: у людей, полиса и цели — нынешние имена. */
export function entryView(
  { personId, by, polisId, goalId, words, ...entry }: BareEntry,
  names: PeopleNames,
  places: PlaceNames,
): ReportEntry {
  const edition = ({ text, people, minutes, at }: Edition) => ({
    text,
    ...(people && {
      people: people.map((line) => ({
        person: names.person(line.personId),
        text: line.text,
      })),
    }),
    ...(minutes !== undefined && { minutes }),
    at,
  });
  const nameOf = (id: string) => places.get(id) ?? id;
  return {
    ...entry,
    person: personId ? names.person(personId) : undefined,
    by: by ? names.person(by) : undefined,
    polis: { polisId, name: nameOf(polisId) },
    goal: goalId ? { projectId: goalId, name: nameOf(goalId) } : undefined,
    words: words && {
      ...edition(words),
      ...(words.previous && { previous: words.previous.map(edition) }),
    },
  };
}
