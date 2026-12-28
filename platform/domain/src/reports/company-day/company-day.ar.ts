import {
  Aggregate,
  AggregateDef,
  type ErrorOf,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import { CompanyDayErrors } from './company-day.errors';
import { CompanyDayState } from './company-day.state';
import type { SummaryTime } from './summary-time';

export const CompanyDayArDef = AggregateDef.define({
  name: 'companyDay',
  label: 'День компании',
  description:
    'Час, в который у компании кончается один итог дня и начинается следующий: один на всё, что внутри неё, кроме вложенных компаний. Называет организатор; записи нет — действует 5:00 по Asia/Oral. Id записи — polisId компании. Событий нет: нынешнего назвавшего отдаёт getSummaryTime.',
  state: CompanyDayState,
  events: {},
  errors: CompanyDayErrors,
});

export class CompanyDayAr extends Aggregate<typeof CompanyDayArDef> {
  private constructor(state: CompanyDayState) {
    super(CompanyDayArDef, state);
  }

  /** Компания впервые называет час; вправе ли он, сверила операция. */
  static create(
    companyId: string,
    { hour, timeZone }: SummaryTime,
    by: string,
    at: Timestamp,
  ): Result<CompanyDayAr, never> {
    return ok(
      new CompanyDayAr({
        ...CompanyDayAr.newState(companyId, at),
        named: { hour, timeZone, by, at },
      }),
    );
  }

  static restore(snapshot: CompanyDayState): CompanyDayAr {
    return new CompanyDayAr(snapshot);
  }

  /** Действующий час: кто и когда его назвал. */
  get named(): CompanyDayState['named'] {
    return this.state.named;
  }

  /** Прежний час и кто его назвал не остаются. */
  setTime(
    { hour, timeZone }: SummaryTime,
    by: string,
    at: Timestamp,
  ): Result<void, ErrorOf<typeof CompanyDayErrors.TIME_SAME>> {
    return this.change(at, (draft) => {
      const { named } = draft;
      if (named.hour === hour && named.timeZone === timeZone) {
        return CompanyDayErrors.TIME_SAME.err();
      }
      draft.named = { hour, timeZone, by, at };
      return ok();
    });
  }
}
