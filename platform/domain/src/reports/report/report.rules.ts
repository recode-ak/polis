import { DomainRuleDef, ok, RulesDef, type Timestamp } from 'dmg-core';
import { ProjectErrors } from '../../projects/contract';
import { ReportErrors } from './report.errors';

/** Закрытие — с днём записи: `happened` рядом бывает, но день не от него. */
type Closed = { readonly at: Timestamp };

/** Что нужно знать о цели — по ответу «Проектов». */
export type ReportGoal = {
  /** Полис, где она стоит. */
  readonly polis: { readonly polisId: string };
  readonly ownPolisId?: string | undefined;
  readonly closed?: Closed | undefined;
};

/** Куда пишут новый отчёт — о дне или о неделе. */
export type WritingPlace = {
  readonly polisId: string;
  readonly now: Timestamp;
  /** Нет — полис открыт. */
  readonly polisClosed?: Closed | undefined;
  /** Нет — отчёт к самому полису. */
  readonly goal?: ReportGoal | undefined;
};

/** Куда и за какой день. */
export type ReportPlace = WritingPlace & { readonly day: string };

/** Нет места — это повтор записанного: дело могли с тех пор закрыть. */
type PlaceCtx<P = WritingPlace> = { readonly place: P | undefined };

const reportGoalNotProject = DomainRuleDef.define({
  name: 'reportGoalNotProject',
  label: 'Названа цель, а не проект',
  description: 'У проекта свой полис: отчёт о нём пишут туда.',
  error: ProjectErrors.HAS_OWN_POLIS,
  check: ({ place }: PlaceCtx) =>
    place?.goal?.ownPolisId
      ? ProjectErrors.HAS_OWN_POLIS.err({ ownPolisId: place.goal.ownPolisId })
      : ok(),
});

const goalIsHere = DomainRuleDef.define({
  name: 'goalIsHere',
  label: 'Цель стоит в полисе отчёта',
  description: 'К цели другого полиса отчёт отсюда не пишут.',
  error: ReportErrors.GOAL_ELSEWHERE,
  check: ({ place }: PlaceCtx) =>
    place?.goal && place.goal.polis.polisId !== place.polisId
      ? ReportErrors.GOAL_ELSEWHERE.err({ polisId: place.goal.polis.polisId })
      : ok(),
});

const DAY_MS = 24 * 60 * 60_000;

/** Следующий день по UTC. */
export const dayAfter = (at: Timestamp): string =>
  new Date(at + DAY_MS).toISOString().slice(0, 10);

/** Последний день, о котором здесь ещё пишут: завтра или день после закрытия. */
export const latestDay = ({ now, polisClosed, goal }: WritingPlace): string =>
  dayAfter(Math.min(now, polisClosed?.at ?? now, goal?.closed?.at ?? now));

const dayNotLate = DomainRuleDef.define({
  name: 'dayNotLate',
  label: 'День не позже годного',
  description:
    'Отчёт пишут за день не позже завтрашнего по UTC, а у закрытой цели и в закрытом полисе — не позже дня после закрытия. Счёт — от дня записи о закрытии. Прошлое не ограничено, и само закрытие отчёту не мешает.',
  error: ReportErrors.DAY_LATE,
  check: ({ place }: PlaceCtx<ReportPlace>) => {
    if (!place) return ok();
    const latest = latestDay(place);
    return place.day > latest ? ReportErrors.DAY_LATE.err({ latest }) : ok();
  },
});

export const ReportRules = RulesDef.define({
  name: 'report',
  label: 'Правила отчётов',
  description: 'К какой цели и за какой день пишут отчёт.',
  rules: { reportGoalNotProject, goalIsHere, dayNotLate },
});
