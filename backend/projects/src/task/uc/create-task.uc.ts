import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  Company,
  CreateTaskUcDef,
  PolisPeople,
  type ProjectAr,
  ProjectErrors,
  type ProjectsModuleDef,
  TaskAr,
} from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import { personAuthor, senderOf } from '../../project/project-access';
import type { ProjectsDeps } from '../../projects.module';
import { namedIn, type TaskAccess } from '../task-access';

type Input = ParsedInputOf<typeof CreateTaskUcDef>;
type Loaded = Omit<TaskAccess, 'task'>;

/** Контекст правил: свободен ли id, годится ли цель и здесь ли названные. */
type Fetched = {
  readonly taskId: string | undefined;
  readonly same: TaskAr | undefined;
  /** По id уже есть история. */
  readonly recorded: boolean;
  readonly polisId: string;
  readonly goal: ProjectAr | undefined;
  readonly named: readonly string[];
  readonly people: PolisPeople;
};

export class CreateTaskUc extends UseCaseFromDef<
  typeof CreateTaskUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(CreateTaskUcDef, deps, module);
  }

  protected async load(
    { polisId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    // biome-ignore lint/plugin: API-07 — кто член полиса, нужно праву
    const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    if (!polis.ok) return polis;
    const sender = senderOf(polis.value, trace);
    return ok({ company: new Company(polis.value), sender });
  }

  protected override async fetch(
    { taskId, polisId, goalId, ...said }: Input,
    { company }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const { projectRepo, taskRepo, records } = this.resolve;
    const goal = goalId ? await projectRepo.findById(goalId) : undefined;
    if (goalId && !goal) {
      return ProjectErrors.NOT_FOUND.err({ projectId: goalId });
    }
    const same = taskId ? await taskRepo.findById(taskId) : undefined;
    const past = taskId ? await records.of(taskId) : [];
    const input = { polisId };
    const res = await this.call(GetParticipantsUcDef, input, caller, trace);
    if (!res.ok) return res;
    const people = new PolisPeople(company, res.value.participants);
    return ok({
      ...{ taskId, same, recorded: past.length > 0 },
      ...{ polisId, goal, named: namedIn(said), people },
    });
  }

  protected async execute(
    { taskId, polisId, text, due, assigneeId, personIds }: Input,
    { goal, sender }: Loaded & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const created = TaskAr.create(
      {
        uuid: taskId ?? crypto.randomUUID(),
        ...{ polisId, text, assigneeId, personIds },
        ...(due && { due }),
        ...(goal && { goal: { projectId: goal.uuid, name: goal.name } }),
      },
      personAuthor(sender, this.subject(caller).uuid),
      this.now(),
      sender.ownerApp,
    );
    if (!created.ok) return created;
    uow.register(created.value, this.resolve.taskRepo);
    return ok({ taskId: created.value.uuid });
  }
}
