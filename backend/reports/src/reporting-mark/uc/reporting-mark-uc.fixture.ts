import {
  GetPolisUcDef,
  ListPolisesUcDef,
  PolisErrors,
  PolisModuleDef,
} from '@polis/domain/polis/contract';
import {
  GetProjectUcDef,
  ListDealsUcDef,
  ProjectErrors,
  ProjectsModuleDef,
} from '@polis/domain/projects/contract';
import { ReportsModuleDef } from '@polis/domain/reports';
import { GetUsersByIdsUcDef, UserModuleDef } from '@polis/domain/user/contract';
import { type Caller, GuestCaller, type Identified, ok } from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import { StubFacade, testAppContext, testUuid } from 'dmg-core/testing';
import { CompanyDayRepoFake } from '../../company-day/company-day.repo.fake';
import { CompanyWeekRepoFake } from '../../company-week/company-week.repo.fake';
import { DaySummaryRepoFake } from '../../day-summary/day-summary.repo.fake';
import { ReportRepoFake } from '../../report/report.repo.fake';
import { as, fromApp, NO_MODEL } from '../../report/uc/report-uc.fixture';
import type { ReportsDeps } from '../../reports.module';
import { WeekReportRepoFake } from '../../week-report/week-report.repo.fake';
import { WeekSummaryRepoFake } from '../../week-summary/week-summary.repo.fake';
import { ReportingMarkRepoFake } from '../reporting-mark.repo.fake';
import { GetReportingMarkUc } from './get-reporting-mark.uc';
import { SetReportingMarkUc } from './set-reporting-mark.uc';

/** Организатор всех полисов. */
export const LEADER = testUuid('leader');
/** Член, не организатор. */
export const MEMBER = testUuid('member');
export const COMPANY = testUuid('company');
export const FLOW = testUuid('flow');
/** Полис рядом с потоком. */
export const NEXT = testUuid('next');
/** Дело компании, у которого свой полис — поток. */
export const FLOW_DEAL = testUuid('flow-deal');
export const LESSON = testUuid('lesson');
export const SCHOOL = 'open-school';
export const T0 = Date.UTC(2027, 0, 11, 9);

type Polis = {
  readonly polisId: string;
  readonly name: string;
  readonly parentId?: string;
};
type Deal = {
  readonly name: string;
  readonly polisId: string;
  readonly ownPolisId?: string;
};
/** Что помечают: полис или дело. */
type Target = { readonly polisId: string } | { readonly goalId: string };

/** Компания, в ней поток с уроком и ещё один полис; ведёт их школа. */
export class ReportingMarkUcStand {
  readonly repo = new ReportingMarkRepoFake();
  readonly polis = new StubFacade(PolisModuleDef);
  readonly projects = new StubFacade(ProjectsModuleDef);
  readonly users = new StubFacade(UserModuleDef);
  readonly ctx = testAppContext({ at: T0 });
  readonly polises: Polis[] = [
    { polisId: COMPANY, name: 'Мастерская' },
    { polisId: FLOW, name: 'Поток', parentId: COMPANY },
    { polisId: NEXT, name: 'Второй поток', parentId: COMPANY },
  ];
  /** Дела; `polisId` — где дело стоит. */
  readonly deals = new Map<string, Deal>([
    [FLOW_DEAL, { name: 'Поток', polisId: COMPANY, ownPolisId: FLOW }],
    [LESSON, { name: 'Урок', polisId: FLOW }],
  ]);
  /** Кто ведёт полисы; нет — не назван. */
  ownerApp: string | undefined = SCHOOL;
  readonly deps: ReportsDeps = {
    app: this.ctx.app,
    facades: new ModuleFacades([this.polis, this.projects, this.users]),
    reportRepo: new ReportRepoFake(),
    companyDayRepo: new CompanyDayRepoFake(),
    companyWeekRepo: new CompanyWeekRepoFake(),
    daySummaryRepo: new DaySummaryRepoFake(),
    reportingMarkRepo: this.repo,
    weekReportRepo: new WeekReportRepoFake(),
    weekSummaryRepo: new WeekSummaryRepoFake(),
    model: NO_MODEL,
  };

  constructor() {
    this.polis.answer(GetPolisUcDef, (input) => {
      const polisId = 'polisId' in input ? input.polisId : '';
      const polis = this.polises.find((one) => one.polisId === polisId);
      if (!polis) return PolisErrors.NOT_FOUND.err({ polisId });
      const { ownerApp } = this;
      return ok({
        ...{ ...polis, kind: 'project', since: 0, ownerApp, inside: [] },
        leader: { personId: LEADER },
        members: [
          { person: { personId: LEADER }, since: 0, organizerSince: 0 },
          { person: { personId: MEMBER }, since: 0 },
        ].map((member) => ({ ...member, voice: true })),
        // Закрытое пометить можно: отказа нет ни в одном случае.
        closed: { basis: 'Окончен', at: 0 },
      }) as never;
    });
    this.polis.answer(ListPolisesUcDef, () => ok([...this.polises]) as never);
    this.projects.answer(GetProjectUcDef, ({ projectId }) => {
      const deal = this.deals.get(projectId);
      if (!deal) return ProjectErrors.NOT_FOUND.err({ projectId });
      const { polisId, ...rest } = deal;
      return ok({ projectId, ...rest, polis: { polisId } }) as never;
    });
    this.projects.answer(ListDealsUcDef, ({ polisId, polisIds, projectIds }) =>
      ok(
        [...this.deals]
          .map(([projectId, { polisId, ownPolisId, name }]) => ({
            ...{ projectId, name },
            ...{ polisId: ownPolisId ?? polisId, ownPolisId },
          }))
          .filter((deal) =>
            projectIds
              ? projectIds.includes(deal.projectId)
              : (polisIds ?? [polisId]).includes(deal.polisId),
          ),
      ),
    );
    this.users.answer(GetUsersByIdsUcDef, ({ userIds }) => {
      const user = { name: 'Анна', telegramId: 1, createdAt: 0 };
      const users = userIds.map((uuid) => ({ uuid, ...user }));
      return ok({ users, unavailable: [] }) as never;
    });
  }

  /** Организатор из школы, если не сказано иначе. */
  set(
    target: Target,
    mark: 'auto' | 'sensitive' | null = 'auto',
    caller: Caller<Identified> = as(LEADER),
    app: string | undefined = SCHOOL,
  ) {
    const input = { ...target, mark };
    return new SetReportingMarkUc(this.deps, ReportsModuleDef).handle(
      input as never,
      caller,
      fromApp(app),
    );
  }

  /** Читает гость. */
  get(target: Target) {
    return new GetReportingMarkUc(this.deps, ReportsModuleDef).handle(
      target as never,
      new GuestCaller(),
      fromApp(),
    );
  }
}
