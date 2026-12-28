import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  type Acceptors,
  Company,
  GoalTree,
  type ProjectAr,
  ProjectErrors,
  type ProjectsModuleDef,
  type TaskAr,
  TransferProjectUcDef,
} from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { acceptorsOf, type ProjectAccess, senderOf } from '../project-access';

type Input = ParsedInputOf<typeof TransferProjectUcDef>;

/** Контекст права `canTransfer` — `from` и `to`; имена полисов — для записи. */
type Loaded = {
  readonly project: ProjectAr;
  readonly from: Company;
  readonly to: Company;
  /** Спрашивают хозяина прежнего полиса: новый только принимает. */
  readonly sender: ProjectAccess['sender'];
  readonly fromName: string;
  readonly toName: string;
  /** Кто ведёт новый полис: о снятом принимающем узнаёт он. */
  readonly toApp: string | undefined;
};

/**
 * Контекст правил `managerIsMember` и `nameFree`: `company` — новый полис, —
 * `noGoalsInside` и `insideClosed`: ему остаются задачи, целей внутри уже нет.
 * `managerId` нет у проекта со своим полисом — его раньше отсеет `noOwnPolis`.
 */
type Fetched = {
  readonly company: Company;
  readonly managerId?: string;
  readonly name: string;
  /** Дело верхнее: сверяют с верхними. */
  readonly outerId: undefined;
  readonly others: readonly ProjectAr[];
  readonly inside: ProjectAccess['inside'];
  readonly within: readonly ProjectAr[];
  readonly tasks: readonly TaskAr[];
  /** Дела прежнего полиса: заводили ли что внутри цели. */
  readonly tree: GoalTree;
  /** Кто вправе принимать в новом полисе. */
  readonly acceptors: Acceptors;
};

export class TransferProjectUc extends UseCaseFromDef<
  typeof TransferProjectUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(TransferProjectUcDef, deps, module);
  }

  protected async load(
    { projectId, polisId }: Input,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const project = await this.resolve.projectRepo.findById(projectId);
    if (!project) return ProjectErrors.NOT_FOUND.err({ projectId });
    const own = { polisId: project.polisId };
    // biome-ignore lint/plugin: API-07 — кто организатор прежнего полиса, нужно праву
    const from = await this.call(GetPolisUcDef, own, caller, trace);
    if (!from.ok) return from;
    // biome-ignore lint/plugin: API-07 — кто организатор нового полиса, нужно праву
    const to = await this.call(GetPolisUcDef, { polisId }, caller, trace);
    if (!to.ok) return to;
    return ok({
      project,
      from: new Company(from.value),
      to: new Company(to.value),
      sender: senderOf(from.value, trace),
      fromName: from.value.name,
      toName: to.value.name,
      toApp: to.value.ownerApp,
    });
  }

  /** Сам проект — не сосед: иначе «уже там» ответило бы «имя занято». */
  protected override async fetch(
    { projectId, polisId }: Input,
    { project, to }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const { acceptorId } = project;
    const acceptors = await acceptorsOf(to, polisId, acceptorId, (input) =>
      this.call(GetParticipantsUcDef, input, caller, trace),
    );
    if (!acceptors.ok) return acceptors;
    const { name, managerId } = project.details();
    const all = await this.resolve.projectRepo.findByPolis(polisId);
    const others = all.filter(({ uuid }) => uuid !== projectId);
    // Уже там — ни задач, ни целей не показываем: повтор должен услышать «не изменилось».
    const { polisId: placedAt } = project;
    const { projectRepo, taskRepo } = this.resolve;
    const isThere = placedAt === polisId;
    const tasks = isThere ? [] : await taskRepo.findByPolis(placedAt);
    const goals = isThere ? [] : await projectRepo.findByPolis(placedAt);
    return ok({
      ...{ inside: [], within: [], tasks, tree: new GoalTree(goals) },
      ...{ company: to, managerId, name, others },
      outerId: undefined,
      acceptors: acceptors.value,
    });
  }

  protected async execute(
    { polisId, reason }: Input,
    { project, fromName, toName, toApp, acceptors }: Loaded & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const res = project.transfer(
      { polis: { polisId, name: toName }, fromName, reason, acceptors },
      this.subject(caller).uuid,
      this.now(),
      toApp,
    );
    if (!res.ok) return res;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
