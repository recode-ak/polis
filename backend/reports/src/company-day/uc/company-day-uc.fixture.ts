import {
  GetPolisUcDef,
  ListPolisesUcDef,
  PolisErrors,
  PolisModuleDef,
} from '@polis/domain/polis/contract';
import { ReportsModuleDef } from '@polis/domain/reports';
import { GetUsersByIdsUcDef, UserModuleDef } from '@polis/domain/user/contract';
import {
  type Caller,
  CoreErrors,
  GuestCaller,
  type Identified,
  ok,
} from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import { StubFacade, testAppContext, testUuid } from 'dmg-core/testing';
import { CompanyWeekRepoFake } from '../../company-week/company-week.repo.fake';
import { DaySummaryRepoFake } from '../../day-summary/day-summary.repo.fake';
import { ReportRepoFake } from '../../report/report.repo.fake';
import { as, fromApp, NO_MODEL } from '../../report/uc/report-uc.fixture';
import { ReportingMarkRepoFake } from '../../reporting-mark/reporting-mark.repo.fake';
import type { ReportsDeps } from '../../reports.module';
import { WeekReportRepoFake } from '../../week-report/week-report.repo.fake';
import { WeekSummaryRepoFake } from '../../week-summary/week-summary.repo.fake';
import { CompanyDayRepoFake } from '../company-day.repo.fake';
import { GetSummaryTimeUc } from './get-summary-time.uc';
import { SetSummaryTimeUc } from './set-summary-time.uc';

/** Организатор всех полисов. */
export const LEADER = testUuid('leader');
/** Член компании, не организатор. */
export const MEMBER = testUuid('member');
export const COMPANY = testUuid('company');
export const DEPARTMENT = testUuid('department');
/** Проект внутри подразделения. */
export const PROJECT = testUuid('project');
/** Компания внутри компании и проект в ней. */
export const NESTED = testUuid('nested');
export const NESTED_PROJECT = testUuid('nested-project');
/** 11 января 2027, 14:00 по Asia/Oral. */
export const T0 = Date.UTC(2027, 0, 11, 9);
export const EVENING = { hour: 19, timeZone: 'Asia/Oral' };

type Polis = {
  readonly polisId: string;
  readonly name: string;
  readonly kind: string;
  readonly parentId?: string;
};
const POLISES: readonly Polis[] = [
  { polisId: COMPANY, name: 'Мастерская', kind: 'company' },
  ...[
    { polisId: DEPARTMENT, name: 'Цех', kind: 'department', parentId: COMPANY },
    { polisId: PROJECT, name: 'Сайт', kind: 'project', parentId: DEPARTMENT },
    { polisId: NESTED, name: 'Школа', kind: 'company', parentId: COMPANY },
    { polisId: NESTED_PROJECT, name: 'Поток', kind: 'project' },
  ].map((polis) => ({ parentId: NESTED, ...polis })),
];

/** Компания с подразделением, проектом и вложенной компанией. */
export class CompanyDayUcStand {
  readonly repo = new CompanyDayRepoFake();
  readonly polis = new StubFacade(PolisModuleDef);
  readonly users = new StubFacade(UserModuleDef);
  readonly ctx = testAppContext({ at: T0 });
  /** Кто ведёт полисы; нет — не назван. */
  ownerApp: string | undefined;
  /** Полисы закрыты. */
  closed = false;
  readonly module = ReportsModuleDef;
  readonly deps: ReportsDeps = {
    app: this.ctx.app,
    facades: new ModuleFacades([this.polis, this.users]),
    reportRepo: new ReportRepoFake(),
    companyDayRepo: this.repo,
    companyWeekRepo: new CompanyWeekRepoFake(),
    daySummaryRepo: new DaySummaryRepoFake(),
    reportingMarkRepo: new ReportingMarkRepoFake(),
    weekReportRepo: new WeekReportRepoFake(),
    weekSummaryRepo: new WeekSummaryRepoFake(),
    model: NO_MODEL,
  };

  constructor() {
    this.polis.answer(GetPolisUcDef, (input) => {
      const polisId = 'polisId' in input ? input.polisId : '';
      const polis = POLISES.find((one) => one.polisId === polisId);
      if (!polis) return PolisErrors.NOT_FOUND.err({ polisId });
      const { ownerApp, closed } = this;
      return ok({
        ...{ ...polis, since: 0, ownerApp, inside: [] },
        leader: { personId: LEADER },
        members: [
          { person: { personId: LEADER }, since: 0, organizerSince: 0 },
          { person: { personId: MEMBER }, since: 0 },
        ].map((member) => ({ ...member, voice: true })),
        closed: closed ? { basis: 'Окончен', at: 0 } : undefined,
      }) as never;
    });
    this.polis.answer(ListPolisesUcDef, () => ok([...POLISES]) as never);
    this.users.answer(GetUsersByIdsUcDef, ({ userIds }) => {
      const user = { name: 'Анна', telegramId: 1, createdAt: 0 };
      const users = userIds.map((uuid) => ({ uuid, ...user }));
      return ok({ users, unavailable: [] }) as never;
    });
  }

  /** Назвать 19:00 компании — организатором, если не сказано иначе. */
  set(
    input: object = {},
    caller: Caller<Identified> = as(LEADER),
    app?: string,
  ) {
    return new SetSummaryTimeUc(this.deps, this.module).handle(
      { polisId: COMPANY, ...EVENING, ...input } as never,
      caller,
      fromApp(app),
    );
  }

  /** Читает гость. */
  get(polisId = COMPANY) {
    return new GetSummaryTimeUc(this.deps, this.module).handle(
      { polisId } as never,
      new GuestCaller(),
      fromApp(),
    );
  }

  /** Сервис людей не отвечает. */
  silence(): void {
    this.users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'user' }),
    );
  }
}
