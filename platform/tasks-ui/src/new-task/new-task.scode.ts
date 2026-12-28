import {
  ExternalGetParticipantsUcDef,
  ExternalGetPolisUcDef,
  ExternalListPolisesUcDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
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
import { TaskScreenDef } from '../task/task.screen';
import { TaskPlaces } from '../task-places';
import type { Subject } from '../tasks-ui.types';
import { pageOf } from '../words/page';
import { shownIf } from '../words/shown-if';
import { stillRunning } from '../words/task-refusals';
import { UnreadErrors, unreadAs } from '../words/unread';
import { NewTaskScreenDef } from './new-task.screen';

type Screen = typeof NewTaskScreenDef;
type Data = DataOf<Screen>;
type Context = LoadContext<Screen, Subject>;

/** Что уже выбрано; отмеченный, который успел уйти, — уже не выбран. */
const picked = ({ polis, chosen }: Data) => {
  const polisId = polis?.polisId;
  if (polisId === undefined) {
    throw new Error('newTask: полис не выбран, людей на экране нет');
  }
  return { polisId, people: chosen.map(({ personId }) => personId) };
};

export class NewTaskScreenCode extends ScreenCode<Screen, Subject> {
  constructor(private readonly app: string) {
    super();
  }

  override readonly actions: Partial<ActionSteps<Screen, Subject>> = {
    pickPolis: { done: ({ input }) => NewTaskScreenDef.at(input) },
    pickPerson: {
      done: ({ data, input: { personId } }) => {
        const { people, polisId } = picked(data);
        return NewTaskScreenDef.at({
          polisId,
          taskId: crypto.randomUUID(),
          people: people.includes(personId)
            ? people.filter((one) => one !== personId)
            : [...people, personId],
          page: data.page,
        });
      },
    },
    previous: {
      done: ({ params, data }) =>
        NewTaskScreenDef.at({ ...params, page: data.page - 1 }),
    },
    next: {
      done: ({ params, data }) =>
        NewTaskScreenDef.at({ ...params, page: data.page + 1 }),
    },
    give: {
      command: ({ params, data, input }) => {
        const { people, polisId } = picked(data);
        const { taskId } = params;
        if (taskId === undefined) {
          throw new Error('newTask: никто не отмечен, кнопка закрыта');
        }
        const [only, ...others] = people;
        return {
          taskId,
          polisId,
          ...input,
          ...(others.length === 0
            ? { assigneeId: only }
            : { personIds: people }),
        };
      },
      done: (_, { taskId }) => ({
        to: TaskScreenDef.at({ taskId }),
        note: NewTaskScreenDef.notes.given.with(),
      }),
      caught: ({ params }, error) => {
        const { recorded, running } = NewTaskScreenDef.notes;
        const { taskId } = params;
        return taskId === undefined || stillRunning(error)
          ? { to: NewTaskScreenDef.at(params), note: running.with() }
          : { to: TaskScreenDef.at({ taskId }), note: recorded.with() };
      },
    },
    leave: { done: () => NewTaskScreenDef.exits.left.with() },
  };

  override readonly availability: Partial<AvailabilityFns<Screen, Subject>> = {
    pickPolis: shownIf(({ polises }: Data) => polises.length > 0),
    pickPerson: shownIf(({ people }: Data) => people.length > 0),
    previous: shownIf(({ page }: Data) => page > 0),
    next: shownIf(({ page, last }: Data) => page < last),
    give: ({ data: { polis, chosen } }) =>
      polis === undefined
        ? Availability.hidden()
        : Availability.when(chosen.length > 0, 'Сначала отметь, кому поручить'),
  };

  override async load(context: Context): Promise<Result<Data, DomainError>> {
    const seen = await this.find(context);
    return seen.ok
      ? seen
      : err(unreadAs(seen.error, UnreadErrors.PLACE_UNREAD));
  }

  private async find(context: Context): Promise<Result<Data, DomainError>> {
    const { params, read } = context;
    const personId = context.context.subject?.uuid;
    const nothing = { polises: [], people: [], chosen: [], page: 0, last: 0 };
    if (personId === undefined) return ok(nothing);
    const places = new TaskPlaces({ app: this.app, personId });
    if (params.polisId !== undefined) {
      return this.whom(context, params.polisId, places);
    }
    const own = await this.where(read, places);
    if (!own.ok) return own;
    const [only, second] = own.value;
    if (only !== undefined && second === undefined) {
      return this.whom(context, only.polisId, places);
    }
    const { rows, page, last } = pageOf(own.value, params.page);
    return ok({ ...nothing, polises: [...rows], page, last });
  }

  private async where(
    read: Context['read'],
    places: TaskPlaces,
  ): Promise<Result<Data['polises'], DomainError>> {
    const listed = await read(ExternalListPolisesUcDef, {});
    if (!listed.ok) return listed;
    const answers = await Promise.all(
      places
        .toRead(listed.value)
        .map((polisId) =>
          read(ExternalGetPolisUcDef, { polisId, nested: true }),
        ),
    );
    const polises: OutputOf<typeof ExternalGetPolisUcDef>[] = [];
    for (const answer of answers) {
      if (!answer.ok) return answer;
      polises.push(answer.value);
    }
    return ok(places.where(polises));
  }

  private async whom(
    { read, params }: Context,
    polisId: string,
    places: TaskPlaces,
  ): Promise<Result<Data, DomainError>> {
    const [polis, joined] = await Promise.all([
      read(ExternalGetPolisUcDef, { polisId }),
      read(ExternalGetParticipantsUcDef, { polisId }),
    ]);
    if (!polis.ok) return polis;
    if (!joined.ok) return joined;
    const here = places.people(polis.value, joined.value);
    if (here === undefined) return PolisErrors.NOT_FOUND.err({ polisId });
    const chosen = new Set(params.people);
    const people = here.map((one) => ({
      ...one,
      chosen: chosen.has(one.personId),
    }));
    const { rows, page, last } = pageOf(people, params.page);
    return ok({
      polis: { polisId, name: polis.value.name },
      polises: [],
      people: [...rows],
      chosen: people.filter((one) => one.chosen),
      page,
      last,
    });
  }
}
