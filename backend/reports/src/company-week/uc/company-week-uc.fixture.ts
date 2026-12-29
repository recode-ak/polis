import { type Caller, GuestCaller, type Identified } from 'dmg-core';
import {
  COMPANY,
  CompanyDayUcStand,
  LEADER,
} from '../../company-day/uc/company-day-uc.fixture';
import { as, fromApp } from '../../report/uc/report-uc.fixture';
import { CompanyWeekRepoFake } from '../company-week.repo.fake';
import { GetWeekTimeUc } from './get-week-time.uc';
import { SetWeekTimeUc } from './set-week-time.uc';

/** Пятница, 9:00: неделя кончается четвергом. */
export const FRIDAY_9 = { weekday: 5, hour: 9 };

/** Те же компании, что у часа итога; сейчас понедельник, 11 января, 14:00. */
export class CompanyWeekUcStand extends CompanyDayUcStand {
  readonly weeks = new CompanyWeekRepoFake();
  private readonly weekDeps = { ...this.deps, companyWeekRepo: this.weeks };

  /** Назвать пятницу, 9:00, компании — организатором, если не сказано иначе. */
  setWeek(
    input: object = {},
    caller: Caller<Identified> = as(LEADER),
    app?: string,
  ) {
    return new SetWeekTimeUc(this.weekDeps, this.module).handle(
      { polisId: COMPANY, time: FRIDAY_9, ...input } as never,
      caller,
      fromApp(app),
    );
  }

  /** Читает гость. */
  getWeek(polisId = COMPANY) {
    return new GetWeekTimeUc(this.weekDeps, this.module).handle(
      { polisId } as never,
      new GuestCaller(),
      fromApp(),
    );
  }
}
