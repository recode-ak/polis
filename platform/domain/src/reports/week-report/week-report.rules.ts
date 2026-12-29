import { DomainRuleDef, ok, RulesDef } from 'dmg-core';
import { ReportErrors } from '../report/report.errors';
import { dayAfter, latestDay, type WritingPlace } from '../report/report.rules';

/** Куда и за какие дни пишут отчёт о неделе. */
export type WeekPlace = WritingPlace & {
  readonly from: string;
  readonly to: string;
};

const weekNotLate = DomainRuleDef.define({
  name: 'weekNotLate',
  label: 'Неделя не позже годной',
  description:
    'Первый день недели — не позже дня после закрытия цели или полиса, последний — не позже завтрашнего по UTC: дело закрыли посреди недели — её отчёт примут, следующей — нет. Прошлое не ограничено, и неделя может начаться раньше, чем дело завели.',
  error: ReportErrors.DAY_LATE,
  /** Нет места — это повтор записанного: дело могли с тех пор закрыть. */
  check: ({ place }: { readonly place: WeekPlace | undefined }) => {
    if (!place) return ok();
    const start = latestDay(place);
    if (place.from > start) return ReportErrors.DAY_LATE.err({ latest: start });
    const end = dayAfter(place.now);
    return place.to > end ? ReportErrors.DAY_LATE.err({ latest: end }) : ok();
  },
});

export const WeekReportRules = RulesDef.define({
  name: 'weekReport',
  label: 'Правила отчёта за неделю',
  description: 'За какую неделю отчёт ещё пишут.',
  rules: { weekNotLate },
});
