import {
  GetPolisUcDef,
  PolisErrors,
  SetPolisKindUcDef,
} from '@polis/domain/polis/contract';
import {
  ChangePolisKindUcDef,
  Company,
  type ProjectAr,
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
import { type ProjectAccess, senderOf } from '../project-access';

type Input = ParsedInputOf<typeof ChangePolisKindUcDef>;

/** Контекст права `canChangeKind` — `polis` и `parent`. */
type Loaded = {
  readonly polis: Company;
  readonly parent: Company;
  /** Спрашивают хозяина самого полиса: родителя перемена не касается. */
  readonly sender: ProjectAccess['sender'];
  /** Открытое дело, чей это свой полис; нет — менять только полис. */
  readonly project?: ProjectAr;
};

export class ChangePolisKindUc extends UseCaseFromDef<
  typeof ChangePolisKindUcDef,
  ProjectsDeps,
  Loaded
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ChangePolisKindUcDef, deps, module);
  }

  protected async load(
    { polisId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    // biome-ignore lint/plugin: API-07 — кто организатор полиса, нужно праву
    const polis = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    if (!polis.ok) return polis;
    if (!polis.value.parent) return PolisErrors.PARENT_ABSENT.err();
    const above = { polisId: polis.value.parent.polisId };
    // biome-ignore lint/plugin: API-07 — кто организатор родителя, нужно праву
    const parent = await this.call(GetPolisUcDef, above, caller, trace);
    if (!parent.ok) return parent;
    // Дело стоит там же, где его полис.
    const deals = await this.resolve.projectRepo.findByPolis(above.polisId);
    return ok({
      polis: new Company(polis.value),
      parent: new Company(parent.value),
      sender: senderOf(polis.value, trace),
      project: deals.find((one) => one.ownPolisId === polisId && one.isOpen),
    });
  }

  protected async execute(
    { polisId, kind, basis }: Input,
    { project }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    if (project) {
      const by = this.subject(caller).uuid;
      const closed = project.become(kind, basis, by, this.now());
      // biome-ignore lint/plugin: ERR-01: недостижимо — дело взяли открытым
      if (!closed.ok) throw new Error('open-polis: дело уже закрыто');
      uow.register(project, this.resolve.projectRepo);
    }
    // Последним: отказ полиса отменяет и дело. Полис пишется сразу, дело — за
    // ним: сбой между ними оставит дело открытым, и повтор его закроет.
    const input = { polisId, kind, basis };
    const set = await this.call(SetPolisKindUcDef, input, caller, trace);
    if (!set.ok) return set;
    return project || set.value.changed ? ok({}) : PolisErrors.KIND_SAME.err();
  }
}
