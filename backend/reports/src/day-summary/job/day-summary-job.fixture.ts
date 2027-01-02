import {
  LaborModuleDef,
  ListDoneWorkUcDef,
} from '@polis/domain/labor/contract';
import { ListPolisesUcDef, PolisModuleDef } from '@polis/domain/polis/contract';
import {
  ListDealStepsUcDef,
  ListDealsUcDef,
  ListDealTasksUcDef,
  ListDoneTasksUcDef,
  ProjectsModuleDef,
} from '@polis/domain/projects/contract';
import {
  CollectDaySummariesJobDef,
  CompanyDayAr,
  CompanyDayNoticeEvents,
  CompanyWeekAr,
  type CreateReport,
  type CreateWeekReport,
  DaySummaryAr,
  type DaySummaryArDef,
  DEFAULT_SUMMARY_TIME,
  daysAfter,
  type ListDaySummariesUcDef,
  type ListReportsUcDef,
  type ListWeeksUcDef,
  ReportAr,
  ReportingMarkAr,
  ReportsModuleDef,
  type WeekBlocker,
  WeekReportAr,
  WeekSummaryAr,
} from '@polis/domain/reports';
import { GetUsersByIdsUcDef, UserModuleDef } from '@polis/domain/user/contract';
import {
  GuestCaller,
  type InputOf,
  type OutputOf,
  ok,
  type StateOf,
  Trace,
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
import { ReportRepoFake } from '../../report/report.repo.fake';
import { ListReportsUc } from '../../report/uc/list-reports.uc';
import { ReportingMarkRepoFake } from '../../reporting-mark/reporting-mark.repo.fake';
import type { ReportsDeps } from '../../reports.module';
import { ListWeeksUc } from '../../week-report/uc/list-weeks.uc';
import { WeekReportRepoFake } from '../../week-report/week-report.repo.fake';
import { weekIdOf } from '../../week-summary/week-id';
import { WeekSummaryRepoFake } from '../../week-summary/week-summary.repo.fake';
import { DaySummaryRepoFake } from '../day-summary.repo.fake';
import { ListDaySummariesUc } from '../uc/list-day-summaries.uc';
import { ListSummaryEntriesUc } from '../uc/list-summary-entries.uc';
import { CollectDaySummariesJob } from './collect-day-summaries.job';

type Deal = OutputOf<typeof ListDealsUcDef>[number];
type DoneTask = OutputOf<typeof ListDoneTasksUcDef>[number];
type Steps = OutputOf<typeof ListDealStepsUcDef>[number];
type Task = OutputOf<typeof ListDealTasksUcDef>[number];
type DoneWork = OutputOf<typeof ListDoneWorkUcDef>[number];

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
/** 5:00 по Asia/Oral 11 января 2027: полночь UTC. */
export const DAWN = Date.UTC(2027, 0, 11);
export const VERA = testUuid('vera');
export const COMPANY = testUuid('company');
/** Проект компании и дело, которому он принадлежит. */
export const SITE = testUuid('site');
export const SITE_DEAL = testUuid('site-deal');
/** Цель в нём и ещё одна внутри неё. */
export const PAY = testUuid('pay');
export const REFUND = testUuid('refund');
/** Компания внутри компании. */
export const NESTED = testUuid('nested');

/** Когда завели дела и задачи, о которых не сказано иное. */
const LONG_AGO = DAWN - 30 * DAY;

const closedTask = ({ goal, closed, ...task }: DoneTask): Task => ({
  ...{ ...task, goalId: goal?.projectId, state: 'done' },
  ...{ since: { at: LONG_AGO }, closed: { at: closed.at, by: closed.by } },
});

type DaySummaryState = StateOf<typeof DaySummaryArDef>;
type Words = NonNullable<DaySummaryState['words']>;
type Blocker = Words['blockers'][number];

type Polis = {
  readonly polisId: string;
  readonly name: string;
  kind: string;
  readonly parentId?: string;
  readonly ownerApp?: string;
  readonly since?: number;
  readonly closed?: { readonly basis: string; readonly at: number };
};

/** Компания с проектом, двумя целями и вложенной компанией. */
export class DaySummaryJobStand {
  readonly polises: Polis[] = [
    {
      polisId: COMPANY,
      name: 'Мастерская',
      kind: 'company',
      ownerApp: 'bakery',
    },
    { polisId: SITE, name: 'Сайт', kind: 'project', parentId: COMPANY },
    { polisId: NESTED, name: 'Школа', kind: 'company', parentId: COMPANY },
  ];
  readonly deals: Deal[] = [
    {
      ...{ projectId: SITE_DEAL, name: 'Сайт', polisId: SITE },
      ...{ ownPolisId: SITE, result: 'Записываются сами', due: '2027-02-01' },
      goals: {
        ...{ accepted: 3, done: 0, submitted: 1, started: 1 },
        ...{ total: 5, stopped: 0 },
      },
    },
    { ...{ projectId: PAY, name: 'Оплата', polisId: SITE } },
    {
      ...{ projectId: REFUND, name: 'Возврат', polisId: SITE },
      goalId: PAY,
    },
  ];
  /** Ход дел, где он не обычный: заведены в декабре и стоят. */
  readonly steps = new Map<string, Partial<Steps>>();
  readonly tasks: DoneTask[] = [];
  readonly openTasks: Task[] = [];
  readonly works: DoneWork[] = [];
  readonly reportRepo = new ReportRepoFake();
  readonly dayRepo = new CompanyDayRepoFake();
  readonly repo = new DaySummaryRepoFake();
  readonly markRepo = new ReportingMarkRepoFake();
  readonly companyWeekRepo = new CompanyWeekRepoFake();
  readonly sentRepo = new WeekReportRepoFake();
  readonly weekRepo = new WeekSummaryRepoFake();
  readonly polis = new StubFacade(PolisModuleDef);
  readonly projects = new StubFacade(ProjectsModuleDef);
  readonly labor = new StubFacade(LaborModuleDef);
  readonly users = new StubFacade(UserModuleDef);
  readonly ctx = testAppContext({ at: DAWN + HOUR });

  constructor() {
    this.polis.answer(
      ListPolisesUcDef,
      () => ok(this.polises.map((one) => ({ since: DAWN, ...one }))) as never,
    );
    this.projects.answer(ListDealsUcDef, ({ polisIds = [], projectIds }) =>
      ok(
        this.deals.filter(({ polisId, projectId }) =>
          projectIds
            ? projectIds.includes(projectId)
            : polisIds.includes(polisId),
        ),
      ),
    );
    this.projects.answer(
      ListDoneTasksUcDef,
      ({ polisIds = [], goalIds = [], taskIds, from = 0, to = 0 }) =>
        ok(
          this.tasks.filter(({ taskId, polisId, goal, closed: { at } }) =>
            taskIds
              ? taskIds.includes(taskId)
              : (polisIds.includes(polisId) ||
                  goalIds.includes(goal?.projectId ?? '')) &&
                at >= from &&
                at < to,
          ),
        ),
    );
    this.projects.answer(ListDealStepsUcDef, ({ polisIds, projectIds }) =>
      ok(
        this.deals
          .filter(({ polisId, projectId }) =>
            polisIds
              ? polisIds.includes(polisId)
              : projectIds?.includes(projectId),
          )
          .map((deal) => this.stepsOf(deal)),
      ),
    );
    this.projects.answer(
      ListDealTasksUcDef,
      ({ polisIds = [], goalIds = [] }) =>
        ok(
          [...this.openTasks, ...this.tasks.map(closedTask)].filter(
            ({ polisId, goalId }) =>
              goalId ? goalIds.includes(goalId) : polisIds.includes(polisId),
          ),
        ),
    );
    this.labor.answer(
      ListDoneWorkUcDef,
      ({ projectIds = [], workIds, from = 0, to = 0 }) =>
        ok(
          this.works.filter(({ workId, projectId, endedAt: at }) =>
            workIds
              ? workIds.includes(workId)
              : projectIds.includes(projectId) && at >= from && at < to,
          ),
        ),
    );
    this.users.answer(
      GetUsersByIdsUcDef,
      ({ userIds }) =>
        ok({
          users: userIds
            .filter((uuid) => uuid === VERA)
            .map((uuid) => ({ uuid, name: 'Вера', telegramId: 1 })),
          unavailable: [],
        }) as never,
    );
  }

  private stepsOf(deal: Deal): Steps {
    const { projectId, name, polisId, goalId, ownPolisId, due } = deal;
    return {
      ...{ projectId, name, polisId, goalId, ownPolisId, due },
      since: { at: LONG_AGO },
      ...(goalId && { acceptorIds: [VERA] }),
      ...this.steps.get(projectId),
    };
  }

  /** Итоги, как их читает гость. */
  list(input: InputOf<typeof ListDaySummariesUcDef>) {
    return new ListDaySummariesUc(this.deps, ReportsModuleDef).handle(
      input,
      new GuestCaller(),
      Trace.fromRequest({ requestId: crypto.randomUUID() }),
    );
  }

  /** Недели, как их читает гость. */
  weeks(input: InputOf<typeof ListWeeksUcDef>) {
    return new ListWeeksUc(this.deps, ReportsModuleDef).handle(
      input,
      new GuestCaller(),
      Trace.fromRequest({ requestId: crypto.randomUUID() }),
    );
  }

  /** Записи места, как их читает гость. */
  reports(input: InputOf<typeof ListReportsUcDef>) {
    return new ListReportsUc(this.deps, ReportsModuleDef).handle(
      input,
      new GuestCaller(),
      Trace.fromRequest({ requestId: crypto.randomUUID() }),
    );
  }

  /** Неделя 4–10 января от школы: о цели, а не названа — о проекте. */
  week(
    name: string,
    more: Partial<Omit<CreateWeekReport, 'uuid'>> = {},
    at = DAWN,
  ): WeekReportAr {
    const input = {
      ...{ uuid: testUuid(name), polisId: SITE, text: name },
      ...{ from: '2027-01-04', to: '2027-01-10', ...more },
    };
    const week = expectOk(
      WeekReportAr.create(input, { app: 'open-school' }, at),
    );
    this.sentRepo.seed(week.snapshot());
    return week;
  }

  /** Записи итога: вошедшие и нет. */
  entries(summaryId: string) {
    return new ListSummaryEntriesUc(this.deps, ReportsModuleDef).handle(
      { summaryId },
      new GuestCaller(),
      Trace.fromRequest({ requestId: crypto.randomUUID() }),
    );
  }

  private get deps(): ReportsDeps {
    return {
      app: this.ctx.app,
      facades: new ModuleFacades([
        this.polis,
        this.projects,
        this.labor,
        this.users,
      ]),
      reportRepo: this.reportRepo,
      companyDayRepo: this.dayRepo,
      companyWeekRepo: this.companyWeekRepo,
      daySummaryRepo: this.repo,
      reportingMarkRepo: this.markRepo,
      weekReportRepo: this.sentRepo,
      weekSummaryRepo: this.weekRepo,
    };
  }

  /** Прогон в этот миг; каждый — свой процесс. */
  run(at: number) {
    this.ctx.setNow(at);
    return new CollectDaySummariesJob(this.deps, ReportsModuleDef).handle(
      Trace.forJob(CollectDaySummariesJobDef),
    );
  }

  /** Компания уже собрала всё до этого мига. */
  collectedUpTo(upTo: number, companyId = COMPANY): void {
    const day = expectOk(CompanyDayAr.create(companyId, upTo));
    expectOk(day.startFrom(upTo, upTo));
    this.dayRepo.seed(day.snapshot());
    // Недели, что кончились к этому дню, обработаны.
    const at = upTo + 4 * HOUR;
    const week = CompanyWeekAr.create(companyId, at, DEFAULT_SUMMARY_TIME);
    this.companyWeekRepo.seed(expectOk(week).snapshot());
  }

  /** Работа Веры. */
  work(name: string, projectId: string, endedAt: number, blocker?: string) {
    this.works.push({
      ...{ workId: testUuid(name), projectId, personId: VERA, endedAt },
      recordedAt: endedAt + 1,
      text: { topic: name, phrase: `Сделали ${name}`, blocker },
    });
  }

  /** Пометить цель или полис; `null` — снять. */
  async mark(uuid: string, mark: 'auto' | 'sensitive' | null = 'auto') {
    const app = { app: 'open-school' };
    const known = this.markRepo.restored(uuid);
    if (known) expectOk(known.set(mark ?? undefined, app, DAWN));
    const input = { uuid, mark: mark ?? undefined };
    const ar = known ?? expectOk(ReportingMarkAr.create(input, app, DAWN));
    await this.markRepo.save(ar);
  }

  /** Поручение Вере в проекте. */
  task(name: string, at: number, said: Partial<DoneTask['closed']> = {}) {
    this.tasks.push({
      ...{ taskId: testUuid(name), text: name, polisId: SITE },
      ...{ assigneeId: VERA, closed: { at, by: VERA, ...said } },
    });
  }

  /** Открытая задача Веры: в цели, а не названа — в «Текущих» проекта. */
  open(name: string, said: Partial<Task> = {}) {
    this.openTasks.push({
      ...{ taskId: testUuid(name), text: name, polisId: SITE },
      ...{ state: 'active', assigneeId: VERA, since: { at: LONG_AGO } },
      ...said,
    });
  }

  /** Отчёт школы: о цели, а не названа — о проекте; без человека — общий. */
  report(
    name: string,
    day: string,
    at: number,
    more: Partial<
      Pick<CreateReport, 'goalId' | 'personId' | 'polisId' | 'minutes'>
    > = {},
  ): void {
    const input = {
      ...{ uuid: testUuid(name), polisId: SITE, day, text: name, ...more },
    };
    const report = ReportAr.create(input, { app: 'open-school' }, at);
    this.reportRepo.seed(expectOk(report).snapshot());
  }

  /** Неделя 11–17 января, присланная школой. */
  sentWeek(
    name: string,
    about: { polisId?: string; goalId?: string; personId?: string } = {},
  ): void {
    const days = { from: '2027-01-11', to: '2027-01-17' };
    const input = { uuid: testUuid(name), polisId: SITE, ...days, ...about };
    const by = { app: 'open-school' };
    const week = WeekReportAr.create({ ...input, text: name }, by, DAWN);
    this.sentRepo.seed(expectOk(week).snapshot());
  }

  /** Отчёты места за недели, старые первыми. */
  weeksOf(place: string) {
    return this.weekRepo.saved
      .filter(({ goalId, polisId }) => (goalId ?? polisId) === place)
      .toSorted((a, b) => a.to.localeCompare(b.to));
  }

  /**
   * Прежняя неделя, 4–10 января, словами из итогов дней: о цели, а не названа —
   * о проекте.
   */
  gathered(
    text: string,
    {
      polisId = SITE,
      goalId,
      to = '2027-01-10',
      blockers = [],
      days = [],
      made = 'model',
      at = DAWN + 4 * HOUR,
    }: {
      polisId?: string;
      goalId?: string;
      to?: string;
      blockers?: readonly (Partial<WeekBlocker> & { text: string })[];
      days?: readonly string[];
      made?: 'model' | 'day' | 'list';
      at?: number;
    } = {},
  ): WeekSummaryAr {
    const place = { polisId, goalId };
    const end = Date.parse(to) + DAY;
    const about = { ...place, day: to, at: end - HOUR };
    const week = WeekSummaryAr.restore({
      ...{ uuid: weekIdOf(place, to), version: 0, createdAt: at },
      ...{ updatedAt: at, ...place, from: daysAfter(to, -6), to },
      ...{ startsAt: end - 7 * DAY, endsAt: end, timeZone: 'Asia/Oral' },
      standing: { due: '2027-03-01', accepted: 1, total: 4 },
      words: {
        text,
        blockers: blockers.map((one) => ({ ...about, ...one })),
      },
      ...{ made, days: [...days], weeks: [] },
      ...(made === 'model' && { model: 'поддельная' }),
    });
    this.weekRepo.seed(week.snapshot());
    return week;
  }

  /** Прежний итог дня, словами: о цели, а не названа — о проекте. */
  past(
    text: string,
    {
      polisId = SITE,
      goalId,
      day = '2027-01-11',
      blockers = [],
      people = [],
      entered = [],
      made = 'model',
    }: Partial<Pick<DaySummaryState, 'polisId' | 'goalId' | 'day' | 'made'>> & {
      readonly blockers?: readonly (Partial<Blocker> & { text: string })[];
      readonly people?: Words['people'];
      /** Имена вошедших работ. */
      readonly entered?: readonly string[];
    } = {},
  ): DaySummaryAr {
    const from = Date.parse(day);
    const [place, to] = [{ polisId, goalId }, from + DAY];
    const summary = DaySummaryAr.restore({
      uuid: Bun.randomUUIDv5(String(to), goalId ?? polisId),
      ...{ version: 0, createdAt: to, updatedAt: to },
      ...{ ...place, day, from, to, timeZone: 'Asia/Oral', made },
      words: {
        ...{ text, people },
        blockers: blockers.map((one) => ({ ...place, at: from, ...one })),
      },
      entered: entered.map((name) => ({ kind: 'work', id: testUuid(name) })),
      ...(made === 'model' && { model: 'поддельная' }),
    });
    this.repo.seed(summary.snapshot());
    return summary;
  }

  /** Итоги этих мест, а не названы — все, не записать, пока не починят. */
  breakSaves(...places: readonly string[]): () => void {
    const { repo } = this;
    const save = repo.save.bind(repo);
    repo.save = async (summary) => {
      const { goalId, polisId } = summary.place;
      const isBroken =
        places.length === 0 || places.includes(goalId ?? polisId);
      if (isBroken) throw new Error('нет места');
      await save(summary);
    };
    return () => {
      repo.save = save;
    };
  }

  /** Сделать это, когда сборка дошла до последнего соседа — отчётов. */
  whileReading(act: () => Promise<void>): void {
    const { findByPolises } = this.reportRepo;
    this.reportRepo.findByPolises = async (...about) => {
      this.reportRepo.findByPolises = findByPolises;
      await act();
      return findByPolises(...about);
    };
  }

  /** По какой день обработаны недели. */
  weeksUpTo(companyId = COMPANY) {
    return this.companyWeekRepo.restored(companyId)?.upTo;
  }

  /** Организатор сменил день и час недели. */
  setWeek(weekday: number, hour: number, at: number): void {
    const week = this.companyWeekRepo.restoredOrThrow(COMPANY);
    const day = DEFAULT_SUMMARY_TIME;
    expectOk(week.setTime({ weekday, hour }, VERA, at, day));
    this.companyWeekRepo.seed({
      ...week.snapshot(),
      version: week.version + 1,
    });
  }

  /** Итоги места, старые первыми. */
  of(place: string) {
    return this.repo.saved
      .filter(({ goalId, polisId }) => (goalId ?? polisId) === place)
      .toSorted((a, b) => a.to - b.to);
  }

  upTo(companyId = COMPANY) {
    return this.dayRepo.restored(companyId)?.upTo;
  }

  /** Вести приложениям, по порядку. */
  notices() {
    const { name } = CompanyDayNoticeEvents.summaryReady;
    return this.ctx.published
      .filter((event) => event.name === name)
      .map(({ payload }) => payload as { readonly summaryId: string });
  }

  /** Организатор сменил час. */
  setHour(hour: number, at: number): void {
    const day = this.dayRepo.restoredOrThrow(COMPANY);
    const { timeZone } = DEFAULT_SUMMARY_TIME;
    expectOk(day.setTime({ hour, timeZone }, VERA, at));
    this.dayRepo.seed({ ...day.snapshot(), version: day.version + 1 });
  }
}
