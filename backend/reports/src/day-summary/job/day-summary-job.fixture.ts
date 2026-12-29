import {
  LaborModuleDef,
  ListDoneWorkUcDef,
} from '@polis/domain/labor/contract';
import { ListPolisesUcDef, PolisModuleDef } from '@polis/domain/polis/contract';
import {
  ListDealsUcDef,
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
  err,
  GuestCaller,
  type InputOf,
  type OutputOf,
  ok,
  type Result,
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

type Polis = {
  readonly polisId: string;
  readonly name: string;
  kind: string;
  readonly parentId?: string;
  readonly ownerApp?: string;
  readonly since?: number;
  readonly closed?: { readonly basis: string; readonly at: number };
};

/** Что ушло модели: место и текст. */
type Asked = { readonly name: string; readonly text: string };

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
  readonly tasks: DoneTask[] = [];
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
  readonly asked: Asked[] = [];
  /** То же о неделях. */
  readonly askedWeeks: Asked[] = [];
  /** Что отвечает модель о месте с таким именем. */
  answer = async (name: string): Promise<Result<unknown, string>> =>
    ok({ text: `Пересказ: ${name}`, people: [], drop: [] });

  /** Пересказывает ли модель неделю; нет — как решено в домене. */
  isWeekRetold?: boolean;

  /** И о его неделе. */
  answerWeek = async (name: string): Promise<Result<unknown, string>> =>
    ok({ text: `Неделя: ${name}`, drop: [] });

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
      isWeekRetold: this.isWeekRetold,
      model: {
        name: 'поддельная',
        askJson: async (_, text) => {
          const { place, days } = JSON.parse(text);
          const { name } = place;
          (days ? this.askedWeeks : this.asked).push({ name, text });
          return days ? this.answerWeek(name) : this.answer(name);
        },
      },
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

  /** Собранная неделя 4–10 января: о цели, а не названа — о проекте. */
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
    const week = WeekSummaryAr.create(
      {
        uuid: weekIdOf(place, to),
        place: {
          ...{ ...place, name: text, kind: goalId ? 'goal' : 'project' },
          standing: { due: '2027-03-01', accepted: 1, total: 4 },
        },
        week: { from: daysAfter(to, -6), to },
        period: { from: end - 7 * DAY, to: end, timeZone: 'Asia/Oral' },
        report: {
          ...{ text, made, days, weeks: [] },
          blockers: blockers.map((one) => ({ ...about, ...one })),
        },
        model: 'поддельная',
      },
      at,
    );
    this.weekRepo.seed(expectOk(week).snapshot());
    return expectOk(week);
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

  /** Модель молчит о месте с этим именем. */
  silentAbout(name: string): void {
    const { answer } = this;
    this.answer = async (asked) =>
      asked === name ? err('нет ответа') : answer(asked);
  }
}
