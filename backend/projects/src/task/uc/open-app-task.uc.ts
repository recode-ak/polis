import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  Company,
  OpenAppTaskUcDef,
  type ProjectAr,
  ProjectErrors,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import { senderOf } from '../../project/project-access';
import type { ProjectsDeps } from '../../projects.module';
import { type CurrentAppTask, checkOwner, sayAppTask } from '../app-task';
import type { TaskAccess } from '../task-access';
import { goalsOf } from '../task-view';

type Input = ParsedInputOf<typeof OpenAppTaskUcDef>;
type Loaded = Omit<TaskAccess, 'task'>;
type Fetched = CurrentAppTask & {
  readonly app: string;
  readonly polisId: string;
  readonly goal: ProjectAr | undefined;
};

export class OpenAppTaskUc extends UseCaseFromDef<
  typeof OpenAppTaskUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(OpenAppTaskUcDef, deps, module);
  }

  protected async load(
    { polisId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    // biome-ignore lint/plugin: API-07 — какое приложение ведёт полис, нужно праву
    const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    if (!polis.ok) return polis;
    const sender = senderOf(polis.value, trace);
    return ok({ company: new Company(polis.value), sender });
  }

  protected override checkPolicy({ sender }: Loaded) {
    return checkOwner(sender);
  }

  protected override async fetch(
    { kind, key, polisId, goalId }: Input,
    { sender: { app = '' } }: Loaded,
  ) {
    const { projectRepo, taskRepo } = this.resolve;
    const goal = goalId ? await projectRepo.findById(goalId) : undefined;
    if (goalId && !goal) {
      return ProjectErrors.NOT_FOUND.err({ projectId: goalId });
    }
    const own = await taskRepo.findOpenByApp(app, kind);
    const current = own.find((task) => task.app?.key === key);
    const goals = await goalsOf(projectRepo, current ? [current] : []);
    const wasGoal = goals.get(current?.goalId ?? '') ?? null;
    return ok({ app, polisId, goal, current, wasGoal });
  }

  protected async execute(
    { goalId: _, ...said }: Input,
    { app, goal: found, ...now }: Loaded & Fetched,
    uow: UnitOfWork,
  ) {
    const goal = found && { projectId: found.uuid, name: found.name };
    const res = sayAppTask({ ...said, goal }, now, app, this.now());
    if (!res.ok) return res;
    const { taskId, changed, openedFor } = res.value;
    if (changed) uow.register(changed, this.resolve.taskRepo);
    return ok({ taskId, openedFor: [...openedFor] });
  }
}
