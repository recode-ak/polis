import type { GetPolisUcDef } from '@polis/domain/polis/contract';
import type { GetProjectUcDef } from '@polis/domain/projects/contract';
import {
  type CreateReport,
  ReportErrors,
  type ReportPlace,
  type WritingPlace,
} from '@polis/domain/reports';
import type { Author } from '@polis/kernel';
import {
  type Caller,
  CoreErrors,
  type Identified,
  type OutputOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import type { Trace } from 'dmg-core/app';

/** За вызовом нет человека: приложение действует само. */
export const isAlone = (caller: Caller<Identified>): boolean =>
  caller.person() === undefined;

/** Приложение по его подписи; имя — на его слово. Нет — не назвалось. */
export const appOf = ({ channel }: Trace): string | undefined => channel?.name;

/** Новый отчёт, как его прислали, и кто его пишет. */
export type Draft = { readonly said: CreateReport; readonly by: Author };

/** Правилам: нет места — это повтор записанного. */
export type Fetched = Draft & { readonly place: ReportPlace | undefined };

/** Что нужно праву приложения писать за полис. */
export type OwnerApp = {
  readonly polis: OutputOf<typeof GetPolisUcDef>;
  /** Приложение, подписавшее запрос. */
  readonly app: string | undefined;
};

export const ownerDenied = () =>
  CoreErrors.ACCESS_DENIED.err({
    rule: 'ownerAlone',
    denyMessage:
      'Отчёт от имени приложения пишет только приложение, которое ведёт полис, — само, без человека и со своей подписью. Человек о себе — writeReport.',
  });

/** Приложение-хозяин, само, без человека за вызовом. */
export const ownerAlone = (
  { polis: { ownerApp }, app }: OwnerApp,
  caller: Caller<Identified>,
) => {
  const isOwner = app !== undefined && app === ownerApp;
  return isOwner && isAlone(caller) ? ok() : ownerDenied();
};

type Finder<T> = { findById(uuid: string): Promise<T | undefined> };

/**
 * Записан ли такой уже; тот же id с другим содержанием — отказ. Id у отчётов о
 * дне и о неделе общий: занят в соседнем хранилище, `other`, — тоже отказ.
 */
export async function isRepeat<S extends { readonly uuid: string }, E>(
  { said, by }: { readonly said: S; readonly by: Author },
  own: Finder<{ ensureSame(said: S, by: Author): Result<void, E> }>,
  other: Finder<unknown>,
) {
  const same = await own.findById(said.uuid);
  if (same) {
    const res = same.ensureSame(said, by);
    return res.ok ? ok(true) : res;
  }
  return (await other.findById(said.uuid))
    ? ReportErrors.ID_TAKEN.err({ reportId: said.uuid })
    : ok(false);
}

type Goal = OutputOf<typeof GetProjectUcDef>;

/**
 * Что нужно правилам о месте; дни добавляет операция. О цели «Проекты» спрашивает сама операция
 * (`askGoal`), и только когда цель названа: вызов соседа остаётся в её
 * `this.call`.
 */
export async function placeOf<E>(
  { polisId, goalId }: Pick<CreateReport, 'polisId' | 'goalId'>,
  polis: Pick<OutputOf<typeof GetPolisUcDef>, 'closed'>,
  now: Timestamp,
  askGoal: (projectId: string) => Promise<Result<Goal, E>>,
) {
  const place = { polisId, now, polisClosed: polis.closed };
  if (!goalId) return ok<WritingPlace>(place);
  const goal = await askGoal(goalId);
  return goal.ok ? ok<WritingPlace>({ ...place, goal: goal.value }) : goal;
}
