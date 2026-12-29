import { ListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  CollectDaySummariesJobDef,
  CompanyDayAr,
  type ComposedSummary,
  DaySummaryAr,
  type Draft,
  NearestMark,
  type Place,
  type PlaceRef,
  placeIdOf,
  type ReportsModuleDef,
  SUMMARY_INSTRUCTIONS,
  SUMMARY_LIMITS,
  SummaryDay,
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
import { companyEntries, type Polises, read } from '../company-entries';
import type { Ask } from '../day-entries';
import { lineUp, type Polis, polisesOf, recordsOf } from '../day-places';

/** Промежуток, который собирают, и чем кончать, если модель молчит. */
type Collecting = {
  readonly job: JobRun;
  readonly ask: Ask<Called>;
  readonly window: SummaryWindow;
  /** Ждать модель больше нельзя: вместо пересказа — перечень. */
  readonly giveUp: boolean;
};
/** Кого задание спрашивает: имён людей ему не нужно. */
type Called = CallsOf<typeof CollectDaySummariesJobDef>;
type Composed = { readonly place: Place; readonly summary: ComposedSummary };
type Question = Extract<Draft, { readonly question: string }>;

const isQuestion = (draft: Draft): draft is Question => 'question' in draft;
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
    // Начинаем у всех сразу: срок ждать модель не зависит от места в очереди.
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
    // Неделю складывают из итогов дней — после них, и у всех компаний: дни
    // чужих недель не ждут.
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

  /** Промежуток за промежутком, пока не собраны все или не ждём модель. */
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
      const now = this.now();
      const giveUp = day.isOutOfPatience(now);
      const about = { job, ask, window: day.window(now), giveUp };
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
   * Модель отвечала минуты: час могли сменить, а промежуток — закрыть без нас;
   * тогда и весть послал другой.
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

  /** Итоги одного промежутка снизу вверх; записанное не составляют заново. */
  private async compose(polises: Polises, about: Collecting) {
    const { window, ask } = about;
    const { reportRepo } = this.resolve;
    const found = await companyEntries({ ask, reportRepo }, polises, window);
    const { places, entries, deals } = found;
    const records = recordsOf(entries, { places, deals }, window);
    const day = new SummaryDay(places, records, window.timeZone);
    for (const { place, summary } of await this.stored(places, window)) {
      day.keep(place, summary);
    }
    const reports: JobReport[] = [];
    const keep = async (composed: readonly Composed[]) => {
      reports.push(await this.write(composed, about));
      const kept = await this.stored(
        composed.map(({ place }) => place),
        window,
      );
      const byId = new Map(kept.map((one) => [placeIdOf(one.place), one]));
      for (const { place } of composed) {
        const one = byId.get(placeIdOf(place));
        if (one) day.keep(place, one.summary);
        else day.wait(place);
      }
    };
    const line = [...polises.inside, ...polises.above];
    /** Прочесть метки заново: пока модель отвечает, их ставят. */
    const remark = async () => {
      const marks = await this.resolve.reportingMarkRepo.findAll();
      day.mark(new NearestMark(line, deals, marks));
    };
    for (const level of day.levels) {
      for (;;) {
        await remark();
        const drafts = day.drafts(level, SUMMARY_LIMITS.atOnce);
        if (drafts.length === 0) break;
        const ready = drafts.flatMap((one) => (isQuestion(one) ? [] : [one]));
        if (ready.length > 0) {
          await keep(ready);
          continue;
        }
        const four = drafts.filter(isQuestion);
        const before = four.map(({ place }) => day.markedIn(place));
        const said = await Promise.all(four.map((one) => this.ask(one, about)));
        await remark();
        // Пометили, пока отвечали, — ответ не нужен: место соберут заново.
        const same = four.flatMap(({ place }, i) =>
          day.markedIn(place) === before[i] ? [{ place, said: said[i] }] : [],
        );
        for (const { place, said } of same) if (!said) day.wait(place);
        await keep(same.flatMap(({ said }) => said ?? []));
      }
    }
    return { isComplete: day.isComplete, report: wrote(reports) };
  }

  /** Пересказ модели; не вышло — перечень или ничего: спросим позже. */
  private async ask(
    { place, question, read, listed }: Question,
    { giveUp }: Collecting,
  ): Promise<Composed | undefined> {
    const { model } = this.resolve;
    const said = read(await model.askJson(SUMMARY_INSTRUCTIONS, question));
    if (said.ok) return { place, summary: said.value };
    const instead = giveUp ? 'вместо него перечень' : 'спросим позже';
    this.warn(
      `Итог ${placeIdOf(place)} не пересказан, ${instead}: ${said.error}`,
    );
    return giveUp ? { place, summary: listed } : undefined;
  }

  private async write(
    composed: readonly Composed[],
    { job, window }: Collecting,
  ): Promise<JobReport> {
    const { daySummaryRepo, model } = this.resolve;
    return job.forEach(composed, async ({ place, summary }, uow) => {
      const uuid = summaryId(place, window);
      const input = { uuid, place, window, summary, model: model.name };
      const created = DaySummaryAr.create(input, this.now());
      if (!created.ok) return created;
      uow.register(created.value, daySummaryRepo);
      return ok();
    });
  }

  /** Что по этим местам уже лежит. */
  private async stored(
    places: readonly Place[],
    window: SummaryWindow,
  ): Promise<Composed[]> {
    const byId = new Map(places.map((p) => [summaryId(p, window), p]));
    const found = await this.resolve.daySummaryRepo.findByIds([...byId.keys()]);
    return found.flatMap((ar) => {
      const place = byId.get(ar.uuid);
      return place ? [{ place, summary: ar.composed() }] : [];
    });
  }
}

/** Из места и конца промежутка: второй раз тот же итог не запишется. */
const summaryId = (place: PlaceRef, { to }: SummaryWindow): string =>
  Bun.randomUUIDv5(String(to), placeIdOf(place));
