import { ListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  CollectDaySummariesJobDef,
  CompanyDayAr,
  type ComposedDay,
  composeDay,
  DaySummaryAr,
  type Place,
  type PlaceRef,
  placeIdOf,
  type ReportsModuleDef,
  type SummaryWindow,
} from '@polis/domain/reports';
import { ok, type Timestamp } from 'dmg-core';
import {
  type CallsOf,
  JobFromDef,
  type JobReport,
  type JobRun,
} from 'dmg-core/app';
import { knownWeek } from '../../company-week/known-week';
import type { ReportsDeps } from '../../reports.module';
import { endingWeek } from '../../week-summary/ending-week';
import { causeOf, WeekGathering } from '../../week-summary/week-gathering';
import {
  companyStanding,
  marksOver,
  type Polises,
  read,
} from '../company-standing';
import type { Ask } from '../day-entries';
import { lineUp, type Polis, polisesOf } from '../day-places';

/** Промежуток, который собирают. */
type Collecting = {
  readonly job: JobRun;
  readonly ask: Ask<Called>;
  readonly window: SummaryWindow;
};
/** Кого задание спрашивает: имён людей ему не нужно. */
type Called = CallsOf<typeof CollectDaySummariesJobDef>;

const wrote = (reports: readonly JobReport[]): JobReport => ({
  processed: reports.reduce((sum, { processed }) => sum + processed, 0),
  failed: reports.reduce((sum, { failed }) => sum + failed, 0),
});

/**
 * Что делать дальше, каждый раз говорит хранилище, а не память прогона:
 * рядом бывает второй процесс, и записать мог он.
 */
export class CollectDaySummariesJob extends JobFromDef<
  typeof CollectDaySummariesJobDef,
  ReportsDeps
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(CollectDaySummariesJobDef, deps, module);
  }

  protected async run(job: JobRun): Promise<JobReport> {
    const ask: Ask<Called> = (def, about) =>
      this.call(def, about, this.caller, job.trace);
    const polises = read('Полисы', await ask(ListPolisesUcDef, {}));
    const companies = polises.filter(({ kind }) => kind === 'company');
    const weeks = this.weeks(job, ask);
    const reports = [
      await this.begin(job, companies),
      ...(await weeks.begin(companies)),
    ];
    const about = companies.map((company): Polises => {
      const [, ...above] = lineUp(company.polisId, polises);
      return { inside: polisesOf(company, polises), above };
    });
    for (const one of about) {
      reports.push(...(await this.collect(job, ask, one)));
    }
    // Неделю складывают, когда собран её последний день, — после дней, и у
    // всех компаний: дни чужих недель не ждут.
    for (const one of about) reports.push(...(await weeks.collect(one)));
    return wrote(reports);
  }

  private weeks(job: JobRun, ask: Ask<Called>): WeekGathering {
    return new WeekGathering({
      ...{ deps: this.resolve, job, ask, now: () => this.now() },
      warn: (message) => this.warn(message),
    });
  }

  /**
   * Записать промежуток, который кончился, начатым; впервые — откуда собирать.
   * Прочих не пишет: пустой прогон следа не оставляет.
   */
  private async begin(
    job: JobRun,
    companies: readonly Polis[],
  ): Promise<JobReport> {
    const { companyDayRepo, daySummaryRepo } = this.resolve;
    const due: CompanyDayAr[] = [];
    for (const { polisId } of companies) {
      const now = this.now();
      const known = await companyDayRepo.findById(polisId);
      if (known?.isStarted) continue;
      const res = known ? ok(known) : CompanyDayAr.create(polisId, now);
      if (!res.ok) continue;
      const day = res.value;
      const last = await daySummaryRepo.findLastOfPolis(polisId);
      const window = day.window(now, last?.to);
      if (window.to <= now) day.begin(window, now);
      else if (day.upTo === undefined) day.startFrom(window.from, now);
      else continue;
      due.push(day);
    }
    return job.forEach(due, async (day, uow) => {
      uow.register(day, companyDayRepo);
      return ok();
    });
  }

  /** Промежуток за промежутком, пока не собраны все или что-то не записалось. */
  private async collect(
    job: JobRun,
    ask: Ask<Called>,
    polises: Polises,
  ): Promise<JobReport[]> {
    const { companyDayRepo } = this.resolve;
    const [company] = polises.inside;
    const reports: JobReport[] = [];
    for (;;) {
      const day = company && (await companyDayRepo.findById(company.polisId));
      if (!company || !day?.isStarted) return reports;
      const about = { job, ask, window: day.window(this.now()) };
      const { isComplete, report } = await this.compose(polises, about);
      reports.push(report);
      if (!isComplete) return reports;

      const next = await this.finish(company, about);
      reports.push(next);
      if (next.failed > 0) return reports;
    }
  }

  /**
   * Закрыть собранное и, если следующий промежуток уже кончился, начать его.
   * Рядом бывает второй процесс: промежуток могли закрыть без нас, тогда и
   * весть послал он.
   */
  private finish(
    { polisId, ownerApp }: Polis,
    { job, window }: Collecting,
  ): Promise<JobReport> {
    const { companyDayRepo, daySummaryRepo } = this.resolve;
    return job.forEach([polisId], async (id, uow) => {
      const at = this.now();
      const day = await companyDayRepo.findById(id);
      if (!day?.isStarted || day.window(at).to !== window.to) return ok();
      const own = await daySummaryRepo.findById(summaryId({ polisId }, window));
      const summary = own?.details();
      const week = summary && (await this.ending(id, summary.day, at));
      day.finish(at, ownerApp, summary && { ...summary, week });
      const next = day.window(at);
      if (next.to <= at) day.begin(next, at);
      uow.register(day, companyDayRepo);
      return ok();
    });
  }

  /** Неделя, которую кончает этот день; не прочлась — день её не ждёт. */
  private async ending(companyId: string, day: string, at: Timestamp) {
    try {
      const weeks = read(
        'Неделю',
        await knownWeek(this.resolve, companyId, at),
      );
      return endingWeek(weeks, day, at);
    } catch (error) {
      this.warn(`Весть компании ${companyId} без недели: ${causeOf(error)}`);
      return undefined;
    }
  }

  private warn(message: string): void {
    this.resolve.app.logger.warn(this.def.name, message);
  }

  /**
   * Итоги всех мест промежутка; записанное раньше, и прежней версией, — как
   * есть. Собрано, когда лежат все. Метки — последними: их ставят, пока
   * спрашиваем соседей.
   */
  private async compose(polises: Polises, about: Collecting) {
    const { window, ask } = about;
    const { reportRepo, reportingMarkRepo } = this.resolve;
    const sources = { ask, reportRepo };
    const { known, standing } = await companyStanding(sources, polises, window);
    const marks = await marksOver(reportingMarkRepo, polises, known);
    const composed = composeDay({ ...standing, marks });
    const places = composed.map(({ place }) => place);
    const stored = await this.stored(places, window);
    const report = await this.write(
      composed.filter(({ place }) => !stored.has(summaryId(place, window))),
      about,
    );
    const kept = await this.stored(places, window);
    const isComplete = places.every((one) => kept.has(summaryId(one, window)));
    return { isComplete, report };
  }

  private async write(
    composed: readonly ComposedDay[],
    { job, window }: Collecting,
  ): Promise<JobReport> {
    const { daySummaryRepo } = this.resolve;
    return job.forEach(composed, async ({ place, summary }, uow) => {
      const uuid = summaryId(place, window);
      const input = { uuid, place, window, summary };
      const created = DaySummaryAr.create(input, this.now());
      if (!created.ok) return created;
      uow.register(created.value, daySummaryRepo);
      return ok();
    });
  }

  /** Id итогов этих мест, которые уже лежат. */
  private async stored(
    places: readonly Place[],
    window: SummaryWindow,
  ): Promise<ReadonlySet<string>> {
    const ids = places.map((place) => summaryId(place, window));
    const found = await this.resolve.daySummaryRepo.findByIds(ids);
    return new Set(found.map(({ uuid }) => uuid));
  }
}

/** Из места и конца промежутка: второй раз тот же итог не запишется. */
const summaryId = (place: PlaceRef, { to }: SummaryWindow): string =>
  Bun.randomUUIDv5(String(to), placeIdOf(place));
