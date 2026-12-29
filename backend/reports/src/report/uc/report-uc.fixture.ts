import { expect } from 'bun:test';
import type { LanguageModel } from '@polis/be-app';
import {
  LaborModuleDef,
  ListDoneWorkUcDef,
} from '@polis/domain/labor/contract';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  ListPolisesUcDef,
  PolisErrors,
  PolisModuleDef,
} from '@polis/domain/polis/contract';
import {
  GetProjectUcDef,
  ListDealsUcDef,
  ListDoneTasksUcDef,
  ProjectErrors,
  ProjectsModuleDef,
} from '@polis/domain/projects/contract';
import {
  type CreateWeekReport,
  ReportAr,
  ReportsModuleDef,
  WeekReportAr,
} from '@polis/domain/reports';
import { GetUsersByIdsUcDef, UserModuleDef } from '@polis/domain/user/contract';
import {
  CoreErrors,
  type DomainError,
  err,
  type Identified,
  type OutputOf,
  ok,
  type Result,
  SystemCaller,
  Trace,
  UserCaller,
} from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectOk,
  StubFacade,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import { CompanyDayRepoFake } from '../../company-day/company-day.repo.fake';
import { CompanyWeekRepoFake } from '../../company-week/company-week.repo.fake';
import { DaySummaryRepoFake } from '../../day-summary/day-summary.repo.fake';
import { ReportingMarkRepoFake } from '../../reporting-mark/reporting-mark.repo.fake';
import type { ReportsDeps } from '../../reports.module';
import { WeekReportRepoFake } from '../../week-report/week-report.repo.fake';
import { WeekSummaryRepoFake } from '../../week-summary/week-summary.repo.fake';
import { ReportRepoFake } from '../report.repo.fake';

export const REPORT = testUuid('report');
export const TASK = testUuid('task');
export const WORK = testUuid('work');
export const POLIS = testUuid('polis');
export const GOAL = testUuid('goal');
/** Руководит полисом. */
export const LEADER = testUuid('nurbolat');
/** Член полиса. */
export const VERA = testUuid('vera');
/** Участница полиса, не член. */
export const GULNARA = testUuid('gulnara');
/** Была участницей и ушла. */
export const GONE = testUuid('gone');
export const ALIEN = testUuid('alien');
/** Ведёт полис. */
export const SCHOOL = 'open-school';
/** 11 января, утро по UTC. */
export const T0 = Date.UTC(2027, 0, 11, 9);
export const T1 = T0 + 1000;

export const as = (uuid: string) => new UserCaller<Identified>({ uuid });
const from = { module: 'lessons', kind: 'job', name: 'sync' } as const;
/** Приложение само: человека за вызовом нет. */
export const ALONE = new SystemCaller<Identified>(from);
/** Приложение, когда его операцию позвал человек. */
export const behind = (uuid: string) =>
  new SystemCaller<Identified>(from, as(uuid));

/** След запроса из приложения; имя не названо — без подписи. */
export const fromApp = (name?: string) =>
  Trace.fromRequest({
    requestId: crypto.randomUUID(),
    ...(name !== undefined && { channel: { name } }),
  });

/** Операции модель не зовут. */
export const NO_MODEL: LanguageModel = {
  name: '',
  askJson: async () => err('модели нет'),
};

type Closed = { readonly at: number; readonly happened?: { at: number } };
type Goal = {
  readonly polisId?: string;
  readonly ownPolisId?: string;
  readonly closed?: Closed;
};
type DoneTask = OutputOf<typeof ListDoneTasksUcDef>[number];
type DoneWork = OutputOf<typeof ListDoneWorkUcDef>[number];
type Deal = OutputOf<typeof ListDealsUcDef>[number];
type Act = (report: ReportAr) => Result<unknown, DomainError>;
type Seed = Partial<Parameters<typeof ReportAr.create>[0]> & {
  readonly by?: string | { readonly app: string };
  readonly at?: number;
};

/** Кого знает сервис людей; прочие остаются без имени. */
const NAMES: Readonly<Record<string, string>> = {
  ...{ [LEADER]: 'Нурболат', [VERA]: 'Вера', [GULNARA]: 'Гульнара' },
};
/** Полис, куда передали цель. */
export const NEXT_POLIS = testUuid('next-polis');
const POLISES = new Map([
  [POLIS, 'Группа'],
  [NEXT_POLIS, 'Другая группа'],
]);

/** Полис школы: Нурболат и Вера — члены, Гульнара — участница. */
export class ReportUcStand {
  readonly repo = new ReportRepoFake();
  readonly weekRepo = new WeekReportRepoFake();
  readonly polis = new StubFacade(PolisModuleDef);
  readonly projects = new StubFacade(ProjectsModuleDef);
  readonly labor = new StubFacade(LaborModuleDef);
  readonly users = new StubFacade(UserModuleDef);
  readonly ctx = testAppContext({ at: T0 });
  /** Что закрыто выполненным в обоих полисах. */
  readonly doneTasks: DoneTask[] = [];
  /** Что записал «Труд». */
  readonly works: DoneWork[] = [];
  /** Прочие дела, кроме цели. */
  readonly deals: Deal[] = [];
  /** Кто ведёт полис; нет — не назван. */
  ownerApp: string | undefined = SCHOOL;
  polisClosed: Closed | undefined;
  goal: Goal = {};
  readonly module = ReportsModuleDef;
  readonly deps: ReportsDeps = {
    app: this.ctx.app,
    facades: new ModuleFacades([
      this.polis,
      this.projects,
      this.labor,
      this.users,
    ]),
    reportRepo: this.repo,
    companyDayRepo: new CompanyDayRepoFake(),
    companyWeekRepo: new CompanyWeekRepoFake(),
    daySummaryRepo: new DaySummaryRepoFake(),
    reportingMarkRepo: new ReportingMarkRepoFake(),
    weekReportRepo: this.weekRepo,
    weekSummaryRepo: new WeekSummaryRepoFake(),
    model: NO_MODEL,
  };

  constructor() {
    this.polis.answer(GetPolisUcDef, (input) => {
      const polisId = 'polisId' in input ? input.polisId : '';
      const name = POLISES.get(polisId);
      if (!name) return PolisErrors.NOT_FOUND.err({ polisId });
      const { ownerApp, polisClosed } = this;
      return ok({
        ...{ polisId, name, kind: 'group', since: 0, ownerApp },
        ...{ inside: [], leader: { personId: LEADER } },
        members: [LEADER, VERA].map((personId) => ({
          ...{ person: { personId }, since: 0, voice: false },
        })),
        closed: polisClosed && { basis: 'Окончен', ...polisClosed },
      }) as never;
    });
    this.polis.answer(
      ListPolisesUcDef,
      () =>
        ok([...POLISES].map(([polisId, name]) => ({ polisId, name }))) as never,
    );
    const came = { at: 1, how: 'added' as const };
    const period = { periodId: testUuid('period'), came };
    const gone = { ...period, gone: { at: 2, how: 'left' } };
    this.polis.answer(
      GetParticipantsUcDef,
      () =>
        ok({
          participants: [
            { person: { personId: GULNARA }, periods: [gone, period] },
            { person: { personId: GONE }, periods: [period, gone] },
          ],
        }) as never,
    );
    this.projects.answer(GetProjectUcDef, ({ projectId }) => {
      if (projectId !== GOAL) return ProjectErrors.NOT_FOUND.err({ projectId });
      const { polisId = POLIS, ...goal } = this.goal;
      const name = 'Диплом';
      return ok({ projectId, name, polis: { polisId }, ...goal }) as never;
    });
    this.projects.answer(ListDealsUcDef, ({ polisId, projectIds }) => {
      const { ownPolisId, polisId: stands = POLIS } = this.goal;
      const goal = { projectId: GOAL, name: 'Диплом' };
      const all = [{ ...goal, polisId: ownPolisId ?? stands }, ...this.deals];
      return ok(
        all.filter((deal) =>
          projectIds
            ? projectIds.includes(deal.projectId)
            : deal.polisId === polisId,
        ),
      );
    });
    this.labor.answer(ListDoneWorkUcDef, (input) => {
      const { projectIds, personId } = input;
      const { from = 0, to = Number.POSITIVE_INFINITY } = input;
      return ok(
        this.works.filter(
          (work) =>
            (projectIds
              ? projectIds.includes(work.projectId)
              : work.personId === personId) &&
            work.endedAt >= from &&
            work.endedAt < to,
        ),
      );
    });
    this.projects.answer(
      ListDoneTasksUcDef,
      ({
        polisId,
        goalId,
        personId,
        from = 0,
        to = Number.POSITIVE_INFINITY,
      }) => {
        if (polisId && !POLISES.has(polisId))
          return PolisErrors.NOT_FOUND.err({ polisId });
        if (goalId && goalId !== GOAL)
          return ProjectErrors.NOT_FOUND.err({ projectId: goalId });
        return ok(
          this.doneTasks.filter(
            ({ closed, ...task }) =>
              closed.at >= from &&
              closed.at < to &&
              (personId
                ? task.assigneeId === personId
                : goalId
                  ? task.goal?.projectId === goalId
                  : task.polisId === polisId),
          ),
        );
      },
    );
    this.users.answer(GetUsersByIdsUcDef, ({ userIds }) => {
      const users = userIds.flatMap((uuid) => {
        const name = NAMES[uuid];
        return name ? [{ uuid, name, telegramId: 1, createdAt: 0 }] : [];
      });
      return ok({ users, unavailable: [] }) as never;
    });
  }

  /** Сервис людей не отвечает. */
  silence(): void {
    this.users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'user' }),
    );
  }

  /** Поручение Веры, закрытое ею самой; `said` — чем оно отличается. */
  done(
    at: number,
    {
      closed,
      ...said
    }: Partial<Omit<DoneTask, 'closed'>> & {
      readonly closed?: Partial<DoneTask['closed']>;
    } = {},
  ): void {
    this.doneTasks.push({
      ...{ taskId: TASK, text: 'Собрать макет', polisId: POLIS },
      ...{ assigneeId: VERA, ...said },
      closed: { at, by: VERA, ...closed },
    });
  }

  /** Работа Веры по цели, записанная через минуту после конца. */
  work(endedAt: number, said: Partial<DoneWork> = {}): void {
    this.works.push({
      ...{ workId: WORK, projectId: GOAL, personId: VERA },
      ...{ endedAt, recordedAt: endedAt + 60_000 },
      text: { topic: 'Макет', phrase: 'Макет открывается' },
      ...said,
    });
  }

  /** Отчёт, записанный раньше; `acts` — что с ним сделали. */
  seed(
    { by = { app: SCHOOL }, at = T0, ...said }: Seed = {},
    ...acts: readonly Act[]
  ): ReportAr {
    const input = {
      ...{ uuid: REPORT, polisId: POLIS, day: '2027-01-10' },
      ...{ text: 'Сдала макет', ...said },
    };
    const report = expectOk(ReportAr.create(input, by, at));
    for (const act of acts) expectOk(act(report));
    this.repo.seed(report.snapshot());
    return report;
  }

  /** Неделя школы, присланная раньше; `acts` — что с ней сделали. */
  seedWeek(
    said: Partial<CreateWeekReport> = {},
    ...acts: readonly ((week: WeekReportAr) => Result<unknown, DomainError>)[]
  ): void {
    const input = {
      ...{ uuid: REPORT, polisId: POLIS, from: '2027-01-04', to: '2027-01-10' },
      ...{ text: 'Сдала макет', ...said },
    };
    const week = expectOk(WeekReportAr.create(input, { app: SCHOOL }, T0));
    for (const act of acts) expectOk(act(week));
    this.weekRepo.seed(week.snapshot());
  }

  storedWeek() {
    return this.weekRepo.restoredOrThrow(REPORT).snapshot();
  }

  stored() {
    return this.repo.restoredOrThrow(REPORT).snapshot();
  }

  /** Отказ ничего не оставил. */
  expectNothingWritten(): void {
    expect(this.repo.saved).toEqual([]);
    expect(this.weekRepo.saved).toEqual([]);
    expect(this.ctx.published).toEqual([]);
  }
}
