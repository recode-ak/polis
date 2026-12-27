import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  AssignTaskUcDef,
  PolisPeople,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { namedIn, type TaskAccess, taskAccess } from '../task-access';

type Input = ParsedInputOf<typeof AssignTaskUcDef>;

/** Контекст правила о людях. */
type Fetched = {
  /** У закрытой задачи — никого: повтор должен услышать о ней самой. */
  readonly named: readonly string[];
  readonly people: PolisPeople;
};

export class AssignTaskUc extends UseCaseFromDef<
  typeof AssignTaskUcDef,
  ProjectsDeps,
  TaskAccess,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(AssignTaskUcDef, deps, module);
  }

  protected async load(
    { taskId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    return taskAccess(
      this.resolve.taskRepo,
      taskId,
      trace,
      // biome-ignore lint/plugin: API-07 — кто организатор и в полисе ли автор, нужно праву
      (input) => this.call(GetPolisUcDef, input, caller, trace),
    );
  }

  protected override async fetch(
    said: Input,
    { task, company }: TaskAccess,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const input = { polisId: task.polisId };
    const res = await this.call(GetParticipantsUcDef, input, caller, trace);
    if (!res.ok) return res;
    return ok({
      named: task.isOpen ? namedIn(said) : [],
      people: new PolisPeople(company, res.value.participants),
    });
  }

  protected async execute(
    { assigneeId, personIds, reason }: Input,
    { task, sender }: TaskAccess & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const said = { assigneeId, personIds, reason };
    const res = task.assign(said, by, this.now(), sender.ownerApp);
    if (!res.ok) return res;
    uow.register(task, this.resolve.taskRepo);
    return ok({});
  }
}
