import {
  type CompanyWeekAr,
  type ComposedWeek,
  type DaySummaryAr,
  NearestMark,
  type Place,
  placeIdOf,
  SUMMARY_LIMITS,
  SummaryWeek,
  WEEK_INSTRUCTIONS,
  type WeekDays,
  type WeekDraft,
  WeekSummaryAr,
  weekPeriod,
} from '@polis/domain/reports';
import { err, ok, type Result, type Timestamp } from 'dmg-core';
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
import { summaryOfDay } from './summary-of-day';
import { weekIdOf } from './week-id';

/** Чем собирают: прогон задания, соседи от его имени и часы. */
type Run = {
  readonly deps: ReportsDeps;
  readonly job: JobRun;
  readonly ask: Ask<Neighbours>;
  readonly now: () => Timestamp;
  /** Модель не ответила: где и почему, без слов. */
  readonly warn: (message: string) => void;
};
type Composed = { readonly place: Place; readonly report: ComposedWeek };
type Question = Extract<WeekDraft, { readonly question: string }>;
/** Неделя, которую собирают, и чем кончать, если модель молчит. */
type Gathering = {
  readonly days: WeekDays;
  readonly period: ReturnType<typeof weekPeriod>;
  /** Ждать модель больше нельзя: вместо пересказа — перечень. */
  readonly giveUp: boolean;
};

const { atOnce: AT_ONCE } = SUMMARY_LIMITS;
const isQuestion = (draft: WeekDraft): draft is Question => 'question' in draft;
/** Что сломалось и где, без текста ошибки. */
export const causeOf = (error: unknown): string => {
  if (!(error instanceof Error)) return 'не ошибка';
  const { name, cause, stack = '' } = error;
  const at = stack.match(/^\s*at .+$/m)?.[0].trim() ?? '';
  return [name, typeof cause === 'string' ? cause : '', at]
    .filter(Boolean)
    .join(' ');
};
const unique = <T extends { readonly uuid: string }>(all: readonly T[]) => [
  ...new Map(all.map((one) => [one.uuid, one])).values(),
];

/**
 * Отчёты за неделю — шаг задания после итогов дня: последний день недели
 * должен быть собран. Один на прогон: замолчала модель — до конца прогона о
 * неделях её не спрашивают, и у других компаний тоже.
 */
export class WeekGathering {
  /** Сколько вопросов подряд осталось без ответа. */
  private unanswered = 0;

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

  /** Неделя за неделей, пока не собраны все или не ждём дня либо модели. */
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

      const collected = await this.daysOf(polises, days);
      const windows = collected.map(({ day, period }) => ({ day, ...period }));
      const period = weekPeriod(days, windows, time);
      const giveUp = week.isOutOfPatience(now());
      const about = { days, period, giveUp };
      const composed = await this.compose(polises, collected, about);
      reports.push(...composed.reports);
      if (!composed.isComplete) return reports;
      const next = await this.finish(polisId, days);
      reports.push(next);
      if (next.failed > 0) return reports;
    }
  }

  /**
   * Закрыть собранную и, если час следующей уже прошёл, начать её. Модель
   * отвечала минуты: закрыть могли и без нас.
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

  /** Итоги дней недели, стоявшие здесь при сборке. */
  private async daysOf({ inside }: Polises, { from, to }: WeekDays) {
    const { daySummaryRepo } = this.run.deps;
    const found = await Promise.all(
      inside.map(({ polisId }) =>
        daySummaryRepo.findByPolis(polisId, from, to),
      ),
    );
    return found.flat();
  }

  /**
   * Отчёты всех мест недели, по четыре вопроса модели сразу; записанные не
   * составляют заново. Метки читаем перед каждой четвёркой и после ответа.
   */
  private async compose(
    polises: Polises,
    collected: readonly DaySummaryAr[],
    about: Gathering,
  ) {
    const { places, week, remark } = await this.material(
      ...[polises, collected, about],
    );
    const settled = new Set(await this.stored(places, about));
    const reports: JobReport[] = [];
    let isComplete = true;
    const wait = (waiting: readonly Place[]) => {
      for (const place of waiting) settled.add(placeIdOf(place));
      if (waiting.length > 0) isComplete = false;
    };
    const keep = async (composed: readonly Composed[]) => {
      if (composed.length === 0) return;
      reports.push(await this.write(composed, about));
      const kept = composed.map(({ place }) => place);
      const stored = new Set(await this.stored(kept, about));
      for (const id of stored) settled.add(id);
      wait(kept.filter((place) => !stored.has(placeIdOf(place))));
    };
    for (;;) {
      await remark();
      const drafts = places
        .filter((place) => !settled.has(placeIdOf(place)))
        .flatMap((place) => week.draft(place) ?? []);
      const ready = drafts.flatMap((one) => (isQuestion(one) ? [] : [one]));
      await keep(ready);
      const questions = drafts.filter(isQuestion);
      if (questions.length === 0) return { isComplete, reports };

      const isAsking = !this.isSilent;
      const four = isAsking ? questions.slice(0, AT_ONCE) : questions;
      const said = isAsking ? await this.ask(four) : [];
      if (isAsking) await remark();
      // Пометили, пока отвечала, — ответ не нужен.
      const answered = four.flatMap((one, i) =>
        week.isOurs(one.place)
          ? [{ place: one.place, report: this.reportOf(one, said[i], about) }]
          : [],
      );
      await keep(
        answered.flatMap(({ place, report }) =>
          report ? [{ place, report }] : [],
        ),
      );
      wait(answered.flatMap(({ place, report }) => (report ? [] : [place])));
    }
  }

  /** Из чего складывают: места, как стоят теперь, их дни и присланное. */
  private async material(
    polises: Polises,
    collected: readonly DaySummaryAr[],
    { days: { from, to }, period }: Gathering,
  ) {
    const { ask, deps } = this.run;
    const { reportRepo, daySummaryRepo, weekReportRepo } = deps;
    const sources = { ask, reportRepo };
    const found = await companyEntries(sources, polises, period);
    const { places, deals, entries } = found;
    const polisIds = polises.inside.map(({ polisId }) => polisId);
    const here = deals.filter(({ polisId }) => polisIds.includes(polisId));
    const goalIds = here.map(({ projectId }) => projectId);
    // Цель могли передать посреди недели: прежние дни — у прежнего полиса.
    const moved = await Promise.all(
      goalIds.map((id) => daySummaryRepo.findByGoal(id, from, to)),
    );
    const sent = [
      ...(await weekReportRepo.findByPolises(polisIds, from, to)),
      ...(await weekReportRepo.findByGoals(goalIds, from, to)),
    ];
    const week = new SummaryWeek({
      places,
      days: unique([...collected, ...moved.flat()]).map(summaryOfDay),
      sent: unique(sent).map((one) => {
        const { uuid: id, polisId, goalId, personId, words } = one.view();
        return { id, polisId, goalId, personId, text: words?.text };
      }),
      until: to,
      records: recordsOf(entries, { places, deals }, period),
      projects: new Map(
        here.flatMap(({ projectId, ownPolisId }) =>
          ownPolisId ? [[projectId, ownPolisId] as const] : [],
        ),
      ),
    });
    const line = [...polises.inside, ...polises.above];
    /** Прочесть метки заново: пока модель отвечает, их ставят. */
    const remark = async () => {
      const marks = await deps.reportingMarkRepo.findAll();
      const nearest = new NearestMark(line, deals, marks);
      week.mark((place) => nearest.of(place) !== undefined);
    };
    return { places, week, remark };
  }

  /**
   * Замолчала — в этом прогоне больше не спрашиваем. Один вопрос без ответа —
   * ещё не молчание: дело может быть в нём.
   */
  private get isSilent(): boolean {
    return this.unanswered > 1;
  }

  private async ask(four: readonly Question[]) {
    const { model } = this.run.deps;
    const said = await Promise.all(
      four.map(({ question }) => model.askJson(WEEK_INSTRUCTIONS, question)),
    );
    const isAnswered = said.some(({ ok }) => ok);
    this.unanswered = isAnswered ? 0 : this.unanswered + said.length;
    return said;
  }

  /** Пересказ модели; не вышло — перечень или ничего: спросим позже. */
  private reportOf(
    { place, read, listed }: Question,
    said: Result<unknown, string> = err('модель молчит, не спрашивали'),
    { giveUp }: Gathering,
  ): ComposedWeek | undefined {
    const report = read(said);
    if (report.ok) return report.value;
    const instead = giveUp ? 'вместо него перечень' : 'спросим позже';
    this.run.warn(
      `Отчёт за неделю ${placeIdOf(place)} не пересказан, ${instead}: ${report.error}`,
    );
    return giveUp ? listed() : undefined;
  }

  private write(
    composed: readonly Composed[],
    { days, period }: Gathering,
  ): Promise<JobReport> {
    const { deps, job, now } = this.run;
    return job.forEach(composed, async ({ place, report }, uow) => {
      const uuid = weekIdOf(place, days.to);
      const about = { uuid, place, week: days, period, report };
      const model = deps.model.name;
      const created = WeekSummaryAr.create({ ...about, model }, now());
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
