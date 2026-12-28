import {
  GetPolisUcDef,
  PolisErrors,
  SetPolisKindUcDef,
} from '@polis/domain/polis/contract';
import {
  ChangePolisKindUcDef,
  Company,
  ProjectAr,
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

/** Контекст права `canChangeKind` — `polis` и `parent` — и правил нового дела. */
type Loaded = {
  readonly polis: Company;
  readonly parent: Company;
  /** Спрашивают хозяина самого полиса: родителя перемена не касается. */
  readonly sender: ProjectAccess['sender'];
  /** Открытое дело, чей это свой полис. */
  readonly project?: ProjectAr;
  /** Новое дело полиса; нет — его не заводят. */
  readonly fresh?: {
    readonly polisId: string;
    readonly ownPolisId: string;
    readonly name: string;
    readonly managerId: string;
  };
  /** Полис и имя нового дела — правилам; дела не заводят — сверять нечего. */
  readonly ownPolisId?: string;
  readonly name?: string;
  /** Дело верхнее: сверяют с верхними. */
  readonly outerId: undefined;
  readonly others: readonly ProjectAr[];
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
    { polisId, kind }: Input,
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
    const others = await this.resolve.projectRepo.findByPolis(above.polisId);
    const project = others.find(
      (one) => one.ownPolisId === polisId && one.isOpen,
    );
    const { name, leader, kind: was, closed } = polis.value;
    // Закрытому и компании откажет «Полис»: это важнее занятого имени.
    const starts =
      kind === 'project' && !project && !closed && was !== 'company';
    const own = { ownPolisId: polisId, name };
    const managerId = leader.personId;
    return ok({
      polis: new Company(polis.value),
      parent: new Company(parent.value),
      sender: senderOf(polis.value, trace),
      project,
      outerId: undefined,
      others,
      ...(starts && { ...own, fresh: { ...above, ...own, managerId } }),
    });
  }

  protected async execute(
    input: Input,
    { project, fresh, sender }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const { polisId, kind, basis } = input;
    const by = this.subject(caller).uuid;
    /** Дело, которое закрыли или завели. */
    let deal: ProjectAr | undefined;
    if (input.kind !== 'project') {
      deal = project;
      const closed = deal?.become(
        input.kind,
        basis,
        by,
        this.now(),
        sender.ownerApp,
      );
      // biome-ignore lint/plugin: ERR-01: недостижимо — дело взяли открытым
      if (closed?.ok === false) throw new Error('open-polis: дело уже закрыто');
    } else if (fresh) {
      const uuid = crypto.randomUUID();
      const content = { ...fresh, uuid, result: input.result };
      const created = ProjectAr.create(content, by, this.now());
      if (!created.ok) return created;
      deal = created.value;
    }
    if (deal) uow.register(deal, this.resolve.projectRepo);
    // Последним: отказ полиса отменяет и дело. Полис пишется сразу, дело — за
    // ним: сбой между ними оставит дело как было, и повтор его закроет или
    // заведёт.
    const change = { polisId, kind, basis };
    const set = await this.call(SetPolisKindUcDef, change, caller, trace);
    if (!set.ok) return set;
    if (!deal && !set.value.changed) return PolisErrors.KIND_SAME.err();
    if (kind !== 'project') return ok({});
    // Дело не завели, а оно открыто: перевод из проекта оборвался, и оно
    // остаётся прежним.
    return ok({ projectId: (deal ?? project)?.uuid });
  }
}
