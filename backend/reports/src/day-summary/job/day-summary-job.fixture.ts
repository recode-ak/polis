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
  DEFAULT_SUMMARY_TIME,
  ReportAr,
  ReportingMarkAr,
  ReportsModuleDef,
} from '@polis/domain/reports';
import { err, type OutputOf, ok, type Result, Trace } from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectOk,
  StubFacade,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import { CompanyDayRepoFake } from '../../company-day/company-day.repo.fake';
import { ReportRepoFake } from '../../report/report.repo.fake';
import { ReportingMarkRepoFake } from '../../reporting-mark/reporting-mark.repo.fake';
import type { ReportsDeps } from '../../reports.module';
import { DaySummaryRepoFake } from '../day-summary.repo.fake';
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
  readonly closed?: { readonly basis: string; readonly at: number };
};

/** Что ушло модели: место и текст. */
type Asked = { readonly name: string; readonly text: string };

/** Компания с проектом, двумя целями и вложенной компанией. */
export class DaySummaryJobStand {
  readonly polises: Polis[] = [
    { polisId: COMPANY, name: 'Мастерская', kind: 'company' },
    { polisId: SITE, name: 'Сайт', kind: 'project', parentId: COMPANY },
    { polisId: NESTED, name: 'Школа', kind: 'company', parentId: COMPANY },
  ];
  readonly deals: Deal[] = [
    {
      ...{ projectId: SITE_DEAL, name: 'Сайт', polisId: SITE, stages: [] },
      ...{ ownPolisId: SITE, result: 'Записываются сами', due: '2027-02-01' },
      stageCount: { accepted: 3, total: 5 },
    },
    { ...{ projectId: PAY, name: 'Оплата', polisId: SITE, stages: [] } },
    {
      ...{ projectId: REFUND, name: 'Возврат', polisId: SITE, stages: [] },
      goalId: PAY,
    },
  ];
  readonly tasks: DoneTask[] = [];
  readonly works: DoneWork[] = [];
  readonly reportRepo = new ReportRepoFake();
  readonly dayRepo = new CompanyDayRepoFake();
  readonly repo = new DaySummaryRepoFake();
  readonly markRepo = new ReportingMarkRepoFake();
  readonly polis = new StubFacade(PolisModuleDef);
  readonly projects = new StubFacade(ProjectsModuleDef);
  readonly labor = new StubFacade(LaborModuleDef);
  readonly ctx = testAppContext({ at: DAWN + HOUR });
  readonly asked: Asked[] = [];
  /** Что отвечает модель о месте с таким именем. */
  answer = async (name: string): Promise<Result<unknown, string>> =>
    ok({ text: `Пересказ: ${name}`, people: [], drop: [] });

  constructor() {
    this.polis.answer(ListPolisesUcDef, () => ok([...this.polises]) as never);
    this.projects.answer(ListDealsUcDef, ({ polisIds = [] }) =>
      ok(this.deals.filter(({ polisId }) => polisIds.includes(polisId))),
    );
    this.projects.answer(
      ListDoneTasksUcDef,
      ({ polisIds = [], from = 0, to = 0 }) =>
        ok(
          this.tasks.filter(
            ({ polisId, closed: { at } }) =>
              polisIds.includes(polisId) && at >= from && at < to,
          ),
        ),
    );
    this.labor.answer(
      ListDoneWorkUcDef,
      ({ projectIds = [], from = 0, to = 0 }) =>
        ok(
          this.works.filter(
            ({ projectId, endedAt: at }) =>
              projectIds.includes(projectId) && at >= from && at < to,
          ),
        ),
    );
  }

  private get deps(): ReportsDeps {
    return {
      app: this.ctx.app,
      facades: new ModuleFacades([this.polis, this.projects, this.labor]),
      reportRepo: this.reportRepo,
      companyDayRepo: this.dayRepo,
      daySummaryRepo: this.repo,
      reportingMarkRepo: this.markRepo,
      model: {
        name: 'поддельная',
        askJson: async (_, text) => {
          const { name } = JSON.parse(text).place;
          this.asked.push({ name, text });
          return this.answer(name);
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
    more: { goalId?: string; personId?: string; polisId?: string } = {},
  ): void {
    const input = {
      ...{ uuid: testUuid(name), polisId: SITE, day, text: name, ...more },
    };
    const report = ReportAr.create(input, { app: 'open-school' }, at);
    this.reportRepo.seed(expectOk(report).snapshot());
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
