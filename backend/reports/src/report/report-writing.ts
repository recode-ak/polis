import type { GetPolisUcDef } from '@polis/domain/polis/contract';
import type { GetProjectUcDef } from '@polis/domain/projects/contract';
import type { CreateReport, ReportPlace } from '@polis/domain/reports';
import type { Author } from '@polis/kernel';
import {
  type Caller,
  type Identified,
  type OutputOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import type { Trace } from 'dmg-core/app';
import type { ReportRepo } from './report.repo';

/** За вызовом нет человека: приложение действует само. */
export const isAlone = (caller: Caller<Identified>): boolean =>
  caller.person() === undefined;

/** Приложение по его подписи; имя — на его слово. Нет — не назвалось. */
export const appOf = ({ channel }: Trace): string | undefined => channel?.name;

/** Новый отчёт, как его прислали, и кто его пишет. */
export type Draft = { readonly said: CreateReport; readonly by: Author };

/** Правилам: нет места — это повтор записанного. */
export type Fetched = Draft & { readonly place: ReportPlace | undefined };

/** Записан ли такой уже; тот же id с другим содержанием — отказ. */
export async function isRepeat(repo: ReportRepo, { said, by }: Draft) {
  const same = await repo.findById(said.uuid);
  if (!same) return ok(false);
  const res = same.ensureSame(said, by);
  return res.ok ? ok(true) : res;
}

type Goal = OutputOf<typeof GetProjectUcDef>;

/**
 * Что нужно правилам о месте и дне. О цели «Проекты» спрашивает сама операция
 * (`askGoal`), и только когда цель названа: вызов соседа остаётся в её
 * `this.call`.
 */
export async function placeOf<E>(
  { polisId, goalId, day }: CreateReport,
  polis: Pick<OutputOf<typeof GetPolisUcDef>, 'closed'>,
  now: Timestamp,
  askGoal: (projectId: string) => Promise<Result<Goal, E>>,
) {
  const place = { polisId, day, now, polisClosed: polis.closed };
  if (!goalId) return ok<ReportPlace>(place);
  const goal = await askGoal(goalId);
  return goal.ok ? ok<ReportPlace>({ ...place, goal: goal.value }) : goal;
}
