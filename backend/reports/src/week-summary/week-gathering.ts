import {
  ListDealStepsUcDef,
  ListDealTasksUcDef,
} from '@polis/domain/projects/contract';
import {
  type CompanyWeekAr,
  type ComposedWeek,
  composeWeeks,
  NearestMark,
  type Place,
  placeIdOf,
  type SummaryTime,
  type SummaryWindow,
  type WeekDays,
  WeekSummaryAr,
  weekPeriod,
} from '@polis/domain/reports';
import { ok, type Timestamp } from 'dmg-core';
import type { JobReport, JobRun } from 'dmg-core/app';
import { knownWeek } from '../company-week/known-week';
import {
  companyEntries,
  type Neighbours,
  type Polises,
  read,
} from '../day-summary/company-entries';
import type { Ask } from '../day-summary/day-entries';
import { type Polis, recordsOf } from '../day-summary/day-places';
import type { ReportsDeps } from '../reports.module';
import { weekIdOf } from './week-id';

/** Чем собирают: прогон задания, соседи от его имени и часы. */
type Run = {
  readonly deps: ReportsDeps;
  readonly job: JobRun;
  readonly ask: Ask<Neighbours>;
  readonly now: () => Timestamp;
  /** Компания не собралась: чья и почему, без слов. */
  readonly warn: (message: string) => void;
};
/** Неделя, которую собирают. */
type Gathering = {
  readonly days: WeekDays;
  readonly window: SummaryWindow;
};

/** Что сломалось и где, без текста ошибки. */
export const causeOf = (error: unknown): string => {
  if (!(error instanceof Error)) return 'не ошибка';
  const { name, cause, message, stack = '' } = error;
  // В начале стека — сообщение, и строка «at …» бывает в нём самом.
  const at =
    stack
      .replace(message, '')
      .match(/^\s*at .+$/m)?.[0]
      .trim() ?? '';
  return [name, typeof cause === 'string' ? cause : '', at]
    .filter(Boolean)
    .join(' ');
};

/**
 * Отчёты за неделю — шаг задания после итогов дня: последний день недели
 * должен быть собран, по итогам дней видны её миги. Складываются из хода дел,
 * задач и записей.
 */
export class WeekGathering {
  constructor(private readonly run: Run) {}

  /**
   * Начать недели, чей час прошёл, у всех компаний сразу; впервые — запомнить,
   * с какой начинать. Прочих не пишет: пустой прогон следа не оставляет.
   */
  async begin(companies: readonly Polis[]): Promise<JobReport[]> {
    const { deps, job, now } = this.run;
    const due: CompanyWeekAr[] = [];
    const start = async ({ polisId }: Polis) => {
      const at = now();
      const { week, day } = await this.weeksOf(polisId, at);
      const isNew = !(await deps.companyWeekRepo.findById(polisId));
      const isDue = !week.isStarted && week.next(at, day).gatherAt <= at;
      if (!isNew && !isDue) return [];
      week.begin(at, day);
      due.push(week);
      return [];
    };
    const failed: JobReport[] = [];
    for (const company of companies) {
      failed.push(...(await this.apart(company, () => start(company))));
    }
    const begun = await job.forEach(due, async (week, uow) => {
      uow.register(week, deps.companyWeekRepo);
      return ok();
    });
    return [...failed, begun];
  }

  /** Собрать, что пора; сбой у одной компании других не держит. */
  async collect(polises: Polises): Promise<JobReport[]> {
    const [company] = polises.inside;
    return company ? this.apart(company, () => this.gather(polises)) : [];
  }

  /**
   * Сбой чтения остаётся у своей компании: итоги дня и чужие недели важнее.
   * В лог — чей он и какой: сообщение ошибки хранилища бывает со словами людей.
   */
  private async apart(
    { polisId }: Polis,
    step: () => Promise<JobReport[]>,
  ): Promise<JobReport[]> {
    try {
      return await step();
    } catch (error) {
      this.run.warn(`Неделя компании ${polisId} не идёт: ${causeOf(error)}`);
      return [{ processed: 0, failed: 1 }];
    }
  }

  /** Неделя за неделей, пока не собраны все или не ждём дня. */
  private async gather(polises: Polises): Promise<JobReport[]> {
    const { deps, now } = this.run;
    const reports: JobReport[] = [];
    const [company] = polises.inside;
    for (;;) {
      if (!company) return reports;
      const { polisId } = company;
      const { week, day: time } = await this.weeksOf(polisId, now());
      const day = await deps.companyDayRepo.findById(polisId);
      const days = week.next(now(), time);
      if (!week.isStarted || !day?.hasCollected(days.to)) return reports;

      const window = { ...time, ...(await this.periodOf(polises, days, time)) };
      const composed = await this.compose(polises, { days, window });
      reports.push(...composed.reports);
      if (!composed.isComplete) return reports;
      const next = await this.finish(polisId, days);
      reports.push(next);
      if (next.failed > 0) return reports;
    }
  }

  /**
   * Закрыть собранную и, если час следующей уже прошёл, начать её. Рядом
   * бывает второй процесс: закрыть могли и без нас.
   */
  private finish(companyId: string, { to }: WeekDays): Promise<JobReport> {
    const { deps, job, now } = this.run;
    return job.forEach([companyId], async (id, uow) => {
      const at = now();
      const { week, day } = await this.weeksOf(id, at);
      if (!week.isStarted || week.next(at, day).to !== to) return ok();
      week.finish(at);
      week.begin(at, day);
      uow.register(week, deps.companyWeekRepo);
      return ok();
    });
  }

  /** Недели компании и час её дня, нынешние. */
  private async weeksOf(companyId: string, at: Timestamp) {
    return read('Неделю', await knownWeek(this.run.deps, companyId, at));
  }

  /** Миги начала и конца недели — по итогам её крайних дней. */
  private async periodOf(
    { inside }: Polises,
    days: WeekDays,
    time: SummaryTime,
  ) {
    const { daySummaryRepo } = this.run.deps;
    const found = await Promise.all(
      inside.map(({ polisId }) =>
        daySummaryRepo.findByPolis(polisId, days.from, days.to),
      ),
    );
    const collected = found.flat();
    return weekPeriod(
      days,
      collected.map(({ day, period }) => ({ day, ...period })),
      time,
    );
  }

  /** Отчёты всех мест недели; записанные второй раз не пишут и не меняют. */
  private async compose(polises: Polises, about: Gathering) {
    const composed = composeWeeks(await this.standing(polises, about));
    const places = composed.map(({ place }) => place);
    const stored = new Set(await this.stored(places, about));
    const fresh = composed.filter(({ place }) => !stored.has(placeIdOf(place)));
    if (fresh.length === 0) return { isComplete: true, reports: [] };
    const report = await this.write(fresh, about);
    const kept = new Set(await this.stored(places, about));
    const isComplete = places.every((place) => kept.has(placeIdOf(place)));
    return { isComplete, reports: [report] };
  }

  /**
   * Из чего складывают. Метки и присланное — последними: пока спрашивали
   * соседей, место могли пометить или рассказать о нём.
   */
  private async standing(polises: Polises, { days, window }: Gathering) {
    const { ask, deps } = this.run;
    const { reportRepo, weekReportRepo, reportingMarkRepo } = deps;
    const sources = { ask, reportRepo };
    const found = await companyEntries(sources, polises, window);
    const { places, deals, entries } = found;
    const polisIds = polises.inside.map(({ polisId }) => polisId);
    const steps = read('Ход дел', await ask(ListDealStepsUcDef, { polisIds }));
    const goalIds = steps.map(({ projectId }) => projectId);
    const tasks = read(
      'Задачи дел',
      await ask(ListDealTasksUcDef, { goalIds, polisIds }),
    );
    const { from, to } = days;
    const sent = [
      ...(await weekReportRepo.findByPolises(polisIds, from, to)),
      // Цель могли передать: прислали о ней ещё в прежнем полисе.
      ...(await weekReportRepo.findByGoals(goalIds, from, to)),
    ].map((week) => {
      const { polisId, goalId, personId, words, createdAt: at } = week.view();
      return { polisId, goalId, personId, text: words?.text, at };
    });
    const line = [...polises.inside, ...polises.above];
    const marks = await reportingMarkRepo.findAll();
    return {
      ...{ places, deals: steps, tasks, sent, window },
      records: recordsOf(entries, { places, deals }, window),
      marks: new NearestMark(line, deals, marks),
    };
  }

  private write(
    composed: readonly ComposedWeek[],
    { days, window }: Gathering,
  ): Promise<JobReport> {
    const { deps, job, now } = this.run;
    return job.forEach(composed, async (week, uow) => {
      const uuid = weekIdOf(week.place, days.to);
      const about = { ...week, uuid, week: days, period: window };
      const created = WeekSummaryAr.create(about, now());
      if (!created.ok) return created;
      uow.register(created.value, deps.weekSummaryRepo);
      return ok();
    });
  }

  /** У каких из этих мест отчёт уже лежит. */
  private async stored(
    places: readonly Place[],
    { days }: Gathering,
  ): Promise<string[]> {
    const ids = places.map((place) => weekIdOf(place, days.to));
    const found = await this.run.deps.weekSummaryRepo.findByIds(ids);
    return found.map(({ place }) => placeIdOf(place));
  }
}
