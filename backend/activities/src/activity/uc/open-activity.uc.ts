import {
  type ActivitiesModuleDef,
  ActivityAr,
  ActivityErrors,
  OpenActivityUcDef,
} from '@polis/domain/activities';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { GetProjectUcDef, GetTaskUcDef } from '@polis/domain/projects/contract';
import { type Caller, CoreErrors, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ActivitiesDeps } from '../../activities.module';

type Input = ParsedInputOf<typeof OpenActivityUcDef>;
/** Полис дела, каким его видит право: чей он и открыт ли. */
type Place = {
  readonly polisId: string;
  readonly ownerApp: string | undefined;
  readonly isClosed: boolean;
};
type Loaded = {
  /** Чьей подписью подписан запрос. */
  readonly app: string | undefined;
  /** Мероприятие с этим id, если уже есть. */
  readonly known: ActivityAr | undefined;
  /** Нет — это повтор: о деле не спрашивали. */
  readonly place: Place | undefined;
};

export class OpenActivityUc extends UseCaseFromDef<
  typeof OpenActivityUcDef,
  ActivitiesDeps,
  Loaded,
  Identified
> {
  constructor(deps: ActivitiesDeps, module: typeof ActivitiesModuleDef) {
    super(OpenActivityUcDef, deps, module);
  }

  protected async load(
    { activityId, about, kind }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const app = trace.channel?.name;
    const known = await this.resolve.activityRepo.findById(activityId);
    // Повтор узнаётся раньше: полис с тех пор мог закрыться или перейти.
    if (known?.isSame({ app, about, kind })) {
      return ok({ app, known, place: undefined });
    }
    const polisId = await this.polisOf(about, caller, trace);
    if (!polisId.ok) return polisId;
    const input = { polisId: polisId.value };
    // biome-ignore lint/plugin: API-07 — какое приложение ведёт полис, нужно праву
    const polis = await this.call(GetPolisUcDef, input, caller, trace);
    if (!polis.ok) return polis;
    const { ownerApp, closed } = polis.value;
    const place = { ...input, ownerApp, isClosed: closed !== undefined };
    return ok({ app, known, place });
  }

  protected override checkPolicy({ app, place }: Loaded) {
    return !place || (app !== undefined && app === place.ownerApp)
      ? ok()
      : CoreErrors.ACCESS_DENIED.err({
          rule: 'ownerAlone',
          denyMessage:
            'Мероприятие заводит само приложение, которое ведёт полис дела: сделай это из него, со своей подписью.',
        });
  }

  protected async execute(
    { activityId, people = [], ...said }: Input,
    { app = '', known, place }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    if (known) {
      if (place) return ActivityErrors.ID_TAKEN.err();
      const { openedAt, closed } = known;
      return ok({ opened: false, openedAt, closed });
    }
    if (!place || place.isClosed) return PolisErrors.CLOSED.err();
    const { polisId } = place;
    const at = this.now();
    const made = ActivityAr.create(
      { ...said, uuid: activityId, app, polisId, people },
      { at, by: caller.subject()?.uuid },
    );
    if (!made.ok) return made;
    uow.register(made.value, this.resolve.activityRepo);
    return ok({ opened: true, openedAt: at });
  }

  /** Полис дела: у проекта со своим — его, у прочих — где стоит. */
  private async polisOf(
    { kind, id }: Input['about'],
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    if (kind === 'task') {
      const task = await this.call(GetTaskUcDef, { taskId: id }, caller, trace);
      return task.ok ? ok(task.value.polis.polisId) : task;
    }
    const input = { projectId: id };
    const project = await this.call(GetProjectUcDef, input, caller, trace);
    if (!project.ok) return project;
    const { ownPolisId, polis } = project.value;
    return ok(ownPolisId ?? polis.polisId);
  }
}
