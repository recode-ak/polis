import {
  CloseAppTaskUcDef,
  type ProjectsModuleDef,
  type TaskAr,
} from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { checkNamed } from '../app-task';

type Input = ParsedInputOf<typeof CloseAppTaskUcDef>;
type Loaded = {
  readonly app: string | undefined;
  /** Своя открытая с этим видом и ключом. */
  readonly task: TaskAr | undefined;
};

export class CloseAppTaskUc extends UseCaseFromDef<
  typeof CloseAppTaskUcDef,
  ProjectsDeps,
  Loaded
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(CloseAppTaskUcDef, deps, module);
  }

  protected async load(
    { kind, key }: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    const app = trace.channel?.name;
    const { taskRepo } = this.resolve;
    const own = app ? await taskRepo.findOpenByApp(app, kind) : [];
    return ok({ app, task: own.find((task) => task.app?.key === key) });
  }

  protected override checkPolicy({ app }: Loaded) {
    return checkNamed(app);
  }

  protected async execute(
    { outcome }: Input,
    { task }: Loaded,
    uow: UnitOfWork,
  ) {
    if (!task) return ok({ closed: false });
    const res = task.close(outcome, this.now());
    if (!res.ok) return ok({ closed: false });
    uow.register(task, this.resolve.taskRepo);
    return ok({ closed: true });
  }
}
