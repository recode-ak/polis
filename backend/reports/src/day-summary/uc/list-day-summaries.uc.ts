import { ListPolisesUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { ProjectErrors } from '@polis/domain/projects/contract';
import {
  type DaySummaryAr,
  ListDaySummariesUcDef,
  type ReportsModuleDef,
} from '@polis/domain/reports';
import type { PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok, type Timestamp } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { PlaceNames } from '../../report/report-entries';
import type { ReportsDeps } from '../../reports.module';
import {
  type CompanyWeekNow,
  companyWeekNow,
  endingWeek,
} from '../../week-summary/company-week-now';
import type { Ask } from '../day-entries';
import { lineUp } from '../day-places';
import {
  dealsById,
  peopleNames,
  placeNames,
  type StandingNow,
  standingNow,
} from '../standing-now';

type Input = ParsedInputOf<typeof ListDaySummariesUcDef>;
/** Чьи итоги: полис, и названо ли дело; своё у него — полис дела. */
type Asked = {
  readonly polisId: string;
  readonly goalId?: string | undefined;
  readonly ownPolisId?: string | undefined;
};
type Fetched = {
  readonly summaries: readonly DaySummaryAr[];
  readonly missed: StandingNow['missed'];
  readonly places: PlaceNames;
  readonly names: PeopleNames;
  readonly upTo: Timestamp | undefined;
  /** Недели самой компании; спросили не её итоги — их нет. */
  readonly weeks: CompanyWeekNow | undefined;
};

/** День, конец, полис раньше своих целей, id: ответ одинаков всегда. */
const byDay = (a: DaySummaryAr, b: DaySummaryAr): number =>
  Number(a.day > b.day) - Number(a.day < b.day) ||
  a.to - b.to ||
  Number(!!a.place.goalId) - Number(!!b.place.goalId) ||
  Number(a.uuid > b.uuid) - Number(a.uuid < b.uuid);

export class ListDaySummariesUc extends UseCaseFromDef<
  typeof ListDaySummariesUcDef,
  ReportsDeps,
  unknown,
  Identified,
  Fetched
> {
  constructor(deps: ReportsDeps, module: typeof ReportsModuleDef) {
    super(ListDaySummariesUcDef, deps, module);
  }

  /** Чьи итоги читать, у проекта видно только по ответу «Проектов». */
  protected async load() {
    return ok({});
  }

  protected override async fetch(
    input: Input,
    _loaded: unknown,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const ask: Ask = (def, about) => this.call(def, about, caller, trace);
    const asked = await this.asked(input, ask);
    if (!asked.ok) return asked;
    const { polisId } = asked.value;
    const polises = await ask(ListPolisesUcDef, {});
    if (!polises.ok) return polises;
    const line = lineUp(polisId, polises.value);
    if (line.length === 0) return PolisErrors.NOT_FOUND.err({ polisId });

    const { companyDayRepo, reportRepo } = this.resolve;
    const company = line.find(({ kind }) => kind === 'company');
    const day = company && (await companyDayRepo.findById(company.polisId));
    const weeks =
      company?.polisId === polisId && !asked.value.goalId
        ? await companyWeekNow(this.resolve, polisId, this.now())
        : undefined;
    const summaries = await this.summaries(input, asked.value);
    const now = await standingNow(
      { ask, reportRepo },
      polises.value,
      summaries,
    );
    if (!now.ok) return now;
    const { deals, missed } = now.value;

    const shown = summaries.map((summary) => summary.details());
    const goalIds = shown.flatMap(({ goalId, blockers }) => [
      ...[goalId, ...blockers.map((blocker) => blocker.goalId)],
    ]);
    const places = await placeNames(
      ask,
      { polises: polises.value, deals },
      goalIds.filter((id) => id !== undefined),
    );
    if (!places.ok) return places;
    const people = await peopleNames(
      ask,
      shown.flatMap(({ people }) => people.map(({ personId }) => personId)),
    );
    if (!people.ok) return people;
    return ok({
      ...{ summaries, missed, places: places.value, upTo: day?.upTo },
      ...{ names: people.value.names, weeks },
    });
  }

  private async asked({ polisId = '', goalId }: Input, ask: Ask) {
    if (!goalId) return ok<Asked>({ polisId });
    const deals = await dealsById(ask, [goalId]);
    if (!deals.ok) return deals;
    const [deal] = deals.value;
    if (!deal) return ProjectErrors.NOT_FOUND.err({ projectId: goalId });
    const { polisId: managing, ownPolisId } = deal;
    return ok<Asked>({ polisId: managing, goalId, ownPolisId });
  }

  private async summaries(
    { from, to }: Input,
    { polisId, goalId, ownPolisId }: Asked,
  ): Promise<DaySummaryAr[]> {
    const { daySummaryRepo } = this.resolve;
    const ofPolis = async (id: string) =>
      daySummaryRepo.findByPolis(id, from, to);
    if (!goalId) return (await ofPolis(polisId)).toSorted(byDay);
    const own = ownPolisId ? await ofPolis(ownPolisId) : [];
    return [
      ...(await daySummaryRepo.findByGoal(goalId, from, to)),
      ...own.filter(({ place }) => !place.goalId),
    ].toSorted(byDay);
  }

  protected async execute(
    _input: Input,
    { summaries, missed, places, names, upTo, weeks }: Fetched,
  ) {
    const placeOf = (polisId: string, goalId: string | undefined) => {
      const nameOf = (id: string) => places.get(id) ?? id;
      return {
        polis: { polisId, name: nameOf(polisId) },
        ...(goalId && { goal: { projectId: goalId, name: nameOf(goalId) } }),
      };
    };
    return ok({
      summaries: summaries.map((summary) => {
        const { summaryId, polisId, goalId, ...rest } = summary.details();
        const { text, people, blockers, moreBlockers, ...about } = rest;
        const { day, from, to, timeZone, standing, minutes, made } = about;
        const week =
          weeks && !goalId ? endingWeek(weeks, day, this.now()) : undefined;
        return {
          ...{ id: summaryId, ...placeOf(polisId, goalId) },
          ...{ day, from, to, timeZone, standing, minutes, made },
          words: {
            text,
            ...(people.length > 0 && {
              people: people.map(({ personId, text }) => ({
                ...{ person: names.person(personId), text },
              })),
            }),
            ...(blockers.length > 0 && {
              blockers: blockers.map(
                ({ text, topic, polisId, goalId, maybeCleared }) => ({
                  ...{ text, topic, ...placeOf(polisId, goalId) },
                  maybeCleared,
                }),
              ),
            }),
            moreBlockers,
          },
          missed: missed(summary).length,
          ...(week && { week }),
        };
      }),
      upTo,
    });
  }
}
