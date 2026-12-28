import {
  ExternalGetPolisUcDef,
  ExternalListPersonParticipationsUcDef,
  ExternalListPolisesUcDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
import { ExternalListProjectsUcDef } from '@polis/domain/projects/contract';
import {
  type DomainError,
  err,
  type OutputOf,
  ok,
  type Result,
} from 'dmg-core';
import {
  type ActionSteps,
  Availability,
  type AvailabilityFns,
  type DataOf,
  type LoadContext,
  ScreenCode,
} from 'dmg-ui';
import type { Subject } from '../../tasks-ui.types';
import { pageOf } from '../../words/page';
import { placeWords } from '../../words/place-words';
import { shownIf } from '../../words/shown-if';
import { stillRunning } from '../../words/task-refusals';
import { UnreadErrors, unreadAs } from '../../words/unread';
import { ReportScreenDef } from '../report/report.screen';
import { ReportPlaces } from '../report-places';
import { Calendar } from '../words/calendar';
import { NewReportScreenDef } from './new-report.screen';

type Screen = typeof NewReportScreenDef;
type Data = DataOf<Screen>;
type Context = LoadContext<Screen, Subject>;
type Named = { readonly polisId: string; readonly name: string };
/** Место: ещё выбирают или уже выбрано. */
type Where = Pick<Data, 'polis' | 'place' | 'places' | 'page' | 'last'>;

type Polis = OutputOf<typeof ExternalGetPolisUcDef>;
type Polises = {
  readonly listed: Parameters<ReportPlaces['where']>[0];
  readonly full: readonly Polis[];
};

const toPlace = ({ polisId, name }: Named) => ({ placeId: polisId, name });

const EARLY = 'Этот день ещё не наступил';

export class NewReportScreenCode extends ScreenCode<Screen, Subject> {
  /** `app` — имя приложения: в чужие полисы отсюда не пишут. */
  constructor(private readonly app: string) {
    super();
  }

  override readonly actions: Partial<ActionSteps<Screen, Subject>> = {
    pickPlace: {
      done: ({ params: { page: _, ...params }, data, input: { placeId } }) =>
        NewReportScreenDef.at(
          data.polis === undefined
            ? { ...params, polisId: placeId }
            : { ...params, polisId: data.polis.polisId, placeId },
        ),
    },
    previous: {
      done: ({ params, data }) =>
        NewReportScreenDef.at({ ...params, page: data.page - 1 }),
    },
    next: {
      done: ({ params, data }) =>
        NewReportScreenDef.at({ ...params, page: data.page + 1 }),
    },
    pickDay: {
      done: ({ params, input }) =>
        NewReportScreenDef.at({ ...params, ...input }),
    },
    otherDay: {
      done: ({ params, input, context }) =>
        input.day > new Calendar(context).today
          ? {
              to: NewReportScreenDef.at(params),
              note: NewReportScreenDef.notes.future.with(),
            }
          : NewReportScreenDef.at({ ...params, ...input }),
    },
    otherPlace: {
      done: ({ params: { reportId, day } }) =>
        NewReportScreenDef.at({ reportId, day }),
    },
    write: {
      command: ({ params: { reportId, day }, data, input }) => {
        const { polis, place } = data;
        if (polis === undefined || place === undefined) {
          throw new Error('newReport: место не выбрано, кнопки на экране нет');
        }
        const { polisId } = polis;
        const { goalId } = place;
        return {
          reportId,
          polisId,
          ...(goalId === undefined ? {} : { goalId }),
          day,
          ...input,
        };
      },
      done: ({ params: { reportId, day } }) => ({
        to: ReportScreenDef.at({ reportId, day }),
        note: NewReportScreenDef.notes.written.with(),
      }),
      caught: ({ params }, error) => {
        const { recorded, running } = NewReportScreenDef.notes;
        const { reportId, day } = params;
        return stillRunning(error)
          ? { to: NewReportScreenDef.at(params), note: running.with() }
          : {
              to: ReportScreenDef.at({ reportId, day }),
              note: recorded.with(),
            };
      },
    },
    leave: { done: () => NewReportScreenDef.exits.left.with() },
  };

  override readonly availability: Partial<AvailabilityFns<Screen, Subject>> = {
    pickPlace: shownIf(({ places }: Data) => places.length > 0),
    previous: shownIf(({ page }: Data) => page > 0),
    next: shownIf(({ page, last }: Data) => page < last),
    pickDay: shownIf(({ place }: Data) => place !== undefined),
    otherDay: shownIf(({ place }: Data) => place !== undefined),
    // Единственное место выбрано само: сменить не на что.
    otherPlace: ({ params: { polisId, placeId } }) =>
      polisId === undefined && placeId === undefined
        ? Availability.hidden()
        : Availability.yes(),
    write: ({ data: { place, early } }) =>
      place === undefined
        ? Availability.hidden()
        : Availability.when(!early, EARLY),
  };

  override async load(context: Context): Promise<Result<Data, DomainError>> {
    const where = await this.find(context);
    if (!where.ok) return err(unreadAs(where.error, UnreadErrors.PLACE_UNREAD));
    const { day } = context.params;
    const calendar = new Calendar(context.context);
    const { today } = calendar;
    const near = [today, calendar.ago(1)].map((one) => ({
      day: one,
      label: calendar.title(one),
      chosen: one === day,
    }));
    return ok({
      ...where.value,
      when: calendar.words(day),
      early: day > today,
      days: where.value.place === undefined ? [] : near,
    });
  }

  private async find(context: Context): Promise<Result<Where, DomainError>> {
    const { params, read } = context;
    const personId = context.context.subject?.uuid;
    if (personId === undefined) return ok({ places: [], page: 0, last: 0 });
    const own = new ReportPlaces({ app: this.app, personId });
    const [polises, joined] = await Promise.all([
      this.polises(context, own),
      read(ExternalListPersonParticipationsUcDef, { personId }),
    ]);
    if (!polises.ok) return polises;
    if (!joined.ok) return joined;
    const { listed, full } = polises.value;
    const fit = own.where(listed, full, joined.value);
    const [only, second] = fit;
    if (params.polisId !== undefined && only === undefined) {
      return PolisErrors.NOT_FOUND.err({ polisId: params.polisId });
    }
    if (only !== undefined && second === undefined) {
      return this.inside(context, only, own);
    }
    return ok(this.choice(fit.map(toPlace), params.page));
  }

  /** Выбранный полис — его одного; не выбран — все, где человек может быть. */
  private async polises(
    { params: { polisId }, read }: Context,
    own: ReportPlaces,
  ): Promise<Result<Polises, DomainError>> {
    if (polisId !== undefined) {
      const polis = await read(ExternalGetPolisUcDef, { polisId });
      return polis.ok
        ? ok({ listed: [polis.value], full: [polis.value] })
        : polis;
    }
    const listed = await read(ExternalListPolisesUcDef, {});
    if (!listed.ok) return listed;
    const answers = await Promise.all(
      own.tasks
        .toRead(listed.value)
        .map((one) =>
          read(ExternalGetPolisUcDef, { polisId: one, nested: true }),
        ),
    );
    const full: Polis[] = [];
    for (const answer of answers) {
      if (!answer.ok) return answer;
      full.push(answer.value);
    }
    return ok({ listed: listed.value, full });
  }

  /** К какой цели полиса; целей нет — сразу к нему самому. */
  private async inside(
    { params, read }: Context,
    polis: Named,
    own: ReportPlaces,
  ): Promise<Result<Where, DomainError>> {
    const { polisId } = polis;
    const projects = await read(ExternalListProjectsUcDef, { polisId });
    if (!projects.ok) return projects;
    const goals = own.goals(projects.value);
    const placeId =
      params.placeId ?? (goals.length === 0 ? polisId : undefined);
    if (placeId === undefined) {
      const places = [{ placeId: polisId, name: 'Без цели' }, ...goals];
      return ok({ polis, ...this.choice(places, params.page) });
    }
    const goal = goals.find((one) => one.placeId === placeId);
    if (goal === undefined && placeId !== polisId) {
      return PolisErrors.NOT_FOUND.err({ polisId });
    }
    return ok({
      polis,
      place: {
        ...(goal === undefined ? {} : { goalId: goal.placeId }),
        name: placeWords({ polis, goal }),
      },
      places: [],
      page: 0,
      last: 0,
    });
  }

  private choice(all: Data['places'], asked?: number) {
    const { rows, page, last } = pageOf(all, asked);
    return { places: [...rows], page, last };
  }
}
