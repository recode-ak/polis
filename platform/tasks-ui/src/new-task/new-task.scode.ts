import {
  ExternalGetParticipantsUcDef,
  ExternalGetPolisUcDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
import { type DomainError, ok, type Result } from 'dmg-core';
import {
  type ActionSteps,
  Availability,
  type AvailabilityFns,
  type DataOf,
  type LoadContext,
  ScreenCode,
} from 'dmg-ui';
import { TaskScreenDef } from '../task/task.screen';
import type { Subject } from '../tasks-ui.types';
import { pageOf } from '../words/page';
import { shownIf } from '../words/shown-if';
import { NewTaskScreenDef } from './new-task.screen';
import { OwnPolises } from './own-polises';

type Screen = typeof NewTaskScreenDef;
type Data = DataOf<Screen>;
type Context = LoadContext<Screen, Subject>;
type Row = Data['people'][number];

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
    const { params, read } = context;
    const personId = context.context.subject?.uuid;
    const nothing = { polises: [], people: [], chosen: [], page: 0, last: 0 };
    if (personId === undefined) return ok(nothing);
    if (params.polisId !== undefined) {
      return this.whom(context, params.polisId, personId);
    }
    const own = await new OwnPolises(read, this.app).of(personId);
    if (!own.ok) return own;
    const [only, second] = own.value;
    if (only !== undefined && second === undefined) {
      return this.whom(context, only.polisId, personId);
    }
    const { rows, page, last } = pageOf(own.value, params.page);
    return ok({ ...nothing, polises: [...rows], page, last });
  }

  /** Члены и нынешние участники — те, кому polis даёт поручать. */
  private async whom(
    { read, params }: Context,
    polisId: string,
    personId: string,
  ): Promise<Result<Data, DomainError>> {
    const [polis, joined] = await Promise.all([
      read(ExternalGetPolisUcDef, { polisId }),
      read(ExternalGetParticipantsUcDef, { polisId }),
    ]);
    if (!polis.ok) return polis;
    if (!joined.ok) return joined;
    // Поставленное там эти экраны не покажут, а у чужого polis и откажет.
    if (polis.value.ownerApp !== this.app) {
      return PolisErrors.NOT_FOUND.err({ polisId });
    }
    const here = [
      ...polis.value.members,
      ...joined.value.participants.filter(
        ({ periods }) => periods.at(-1)?.gone === undefined,
      ),
    ];
    const chosen = new Set(params.people);
    const people = here
      .map(
        ({ person }): Row => ({
          personId: person.personId,
          name:
            person.personId === personId
              ? 'Ты'
              : (person.name ?? 'Имя неизвестно'),
          chosen: chosen.has(person.personId),
        }),
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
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
