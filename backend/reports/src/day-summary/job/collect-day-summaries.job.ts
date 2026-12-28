import { ListDoneWorkUcDef } from '@polis/domain/labor/contract';
import { ListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  ListDealsUcDef,
  ListDoneTasksUcDef,
} from '@polis/domain/projects/contract';
import {
  CollectDaySummariesJobDef,
  CompanyDayAr,
  type ComposedSummary,
  DaySummaryAr,
  type Draft,
  dayAt,
  type Place,
  placeIdOf,
  type ReportsModuleDef,
  SUMMARY_INSTRUCTIONS,
  SUMMARY_LIMITS,
  SummaryDay,
  type SummaryWindow,
} from '@polis/domain/reports';
import { type DomainError, ok, type Result, type Trace } from 'dmg-core';
import { JobFromDef, type JobReport, type JobRun } from 'dmg-core/app';
import {
  type BareEntry,
  entriesOfDone,
  entryOfReport,
} from '../../report/report-entries';
import type { ReportsDeps } from '../../reports.module';
import { type Polis, placesOf, polisesOf, recordsOf } from '../day-places';

/** Промежуток, который собирают, и чем кончать, если модель молчит. */
type Collecting = {
  readonly job: JobRun;
  readonly window: SummaryWindow;
  /** Ждать модель больше нельзя: вместо пересказа — перечень. */
  readonly giveUp: boolean;
};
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
    const res = await this.call(ListPolisesUcDef, {}, this.caller, job.trace);
    const polises = read('Полисы', res);
    const companies = polises.filter(({ kind }) => kind === 'company');
    // Начинаем у всех сразу: срок ждать модель не зависит от места в очереди.
    const reports = [await this.begin(job, companies)];
    for (const company of companies) {
      const inside = polisesOf(company, polises);
      reports.push(...(await this.collect(job, inside)));
    }
    return wrote(reports);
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
    polises: readonly Polis[],
  ): Promise<JobReport[]> {
    const { companyDayRepo } = this.resolve;
    const [company] = polises;
    const reports: JobReport[] = [];
    for (;;) {
      const day = company && (await companyDayRepo.findById(company.polisId));
      if (!day?.isStarted) return reports;
      const now = this.now();
      const giveUp = day.isOutOfPatience(now);
      const about = { job, window: day.window(now), giveUp };
      const { isComplete, report } = await this.compose(polises, about);
      reports.push(report);
      if (!isComplete) return reports;

      const next = await this.finish(day.uuid, about);
      reports.push(next);
      if (next.failed > 0) return reports;
    }
  }

  /**
   * Закрыть собранное и, если следующий промежуток уже кончился, начать его.
   * Модель отвечала минуты: час могли сменить, а промежуток — закрыть без нас.
   */
  private finish(
    companyId: string,
    { job, window }: Collecting,
  ): Promise<JobReport> {
    const { companyDayRepo } = this.resolve;
    return job.forEach([companyId], async (id, uow) => {
      const at = this.now();
      const day = await companyDayRepo.findById(id);
      if (!day?.isStarted || day.window(at).to !== window.to) return ok();
      day.finish(at);
      const next = day.window(at);
      if (next.to <= at) day.begin(next, at);
      uow.register(day, companyDayRepo);
      return ok();
    });
  }

  /** Итоги одного промежутка снизу вверх; записанное не составляют заново. */
  private async compose(polises: readonly Polis[], about: Collecting) {
    const { window, job } = about;
    const { places, entries } = await this.entries(polises, window, job.trace);
    const records = recordsOf(entries, places, window);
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
    for (const level of day.levels) {
      const drafts = level.flatMap((place) => day.draft(place) ?? []);
      await keep(drafts.flatMap((draft) => (isQuestion(draft) ? [] : [draft])));
      const questions = drafts.filter(isQuestion);
      const { atOnce } = SUMMARY_LIMITS;
      for (let i = 0; i < questions.length; i += atOnce) {
        const four = questions.slice(i, i + atOnce);
        const said = await Promise.all(four.map((one) => this.ask(one, about)));
        four.forEach(({ place }, at) => {
          if (!said[at]) day.wait(place);
        });
        await keep(said.flatMap((composed) => composed ?? []));
      }
    }
    return { isComplete: day.isComplete, report: wrote(reports) };
  }

  /** Пересказ модели; не вышло — перечень или ничего: спросим позже. */
  private async ask(
    { place, question, read, listed }: Question,
    { giveUp }: Collecting,
  ): Promise<Composed | undefined> {
    const { model, app } = this.resolve;
    const said = read(await model.askJson(SUMMARY_INSTRUCTIONS, question));
    if (said.ok) return { place, summary: said.value };
    const instead = giveUp ? 'вместо него перечень' : 'спросим позже';
    app.logger.warn(
      this.def.name,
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

  /** Места компании и записи в них; дни отчётов — с запасом до границ. */
  private async entries(
    polises: readonly Polis[],
    { from, to, timeZone }: SummaryWindow,
    trace: Trace,
  ): Promise<{ places: Place[]; entries: BareEntry[] }> {
    const { caller } = this;
    const polisIds = polises.map(({ polisId }) => polisId);
    const deals = read(
      'Дела',
      await this.call(ListDealsUcDef, { polisIds }, caller, trace),
    );
    const projectIds = deals.map(({ projectId }) => projectId);
    const tasks = read(
      'Поручения',
      await this.call(
        ListDoneTasksUcDef,
        { polisIds, from, to },
        caller,
        trace,
      ),
    );
    const works = read(
      'Работу',
      await this.call(
        ListDoneWorkUcDef,
        { projectIds, from, to },
        caller,
        trace,
      ),
    );
    const reports = await this.resolve.reportRepo.findByPolises(
      polisIds,
      dayAt(from, timeZone),
      dayAt(to, timeZone),
    );
    return {
      places: placesOf(polises, deals),
      entries: [
        ...reports.map(entryOfReport),
        ...entriesOfDone({ tasks, works, deals }, timeZone),
      ],
    };
  }
}

/** Из места и конца промежутка: второй раз тот же итог не запишется. */
const summaryId = (place: Place, { to }: SummaryWindow): string =>
  Bun.randomUUIDv5(String(to), placeIdOf(place));

/** Сосед отказал — прогону дальше идти не с чем. */
function read<T>(what: string, res: Result<T, DomainError>): T {
  if (res.ok) return res.value;
  throw new Error(`${what} не прочесть: ${res.error.code}`);
}
