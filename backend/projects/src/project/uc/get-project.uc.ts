import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  type Acceptors,
  GetProjectUcDef,
  type GoalTree,
  type ProjectAr,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { nestedRow, peopleOfNested } from '../nested-view';
import { acceptorsOf, placedAround } from '../project-access';
import { managingCompany, ProjectManagers } from '../project-manager';
import { shownClosing, signed } from '../project-view';

type Input = ParsedInputOf<typeof GetProjectUcDef>;
type Loaded = { readonly project: ProjectAr; readonly tree: GoalTree };
type Fetched = {
  readonly polisName: string;
  readonly managers: ProjectManagers;
  readonly acceptors: Acceptors;
  readonly names: PeopleNames;
};

export class GetProjectUc extends UseCaseFromDef<
  typeof GetProjectUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(GetProjectUcDef, deps, module);
  }

  protected async load({ projectId }: Input) {
    return placedAround(this.resolve.projectRepo, projectId);
  }

  protected override async fetch(
    _input: Input,
    { project, tree }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const { polisId, ownPolisId } = project;
    // `nested`: свой полис дела мог стать компанией, а кто ведёт вложенную, без
    // него не говорят.
    const input = { polisId, nested: true };
    const polis = await this.call(GetPolisUcDef, input, caller, trace);
    if (!polis.ok) return polis;
    const acceptors = await acceptorsOf(
      managingCompany(polis.value, ownPolisId),
      ownPolisId ?? polisId,
      tree.namedOf(project)?.personId,
      (about) => this.call(GetParticipantsUcDef, about, caller, trace),
    );
    if (!acceptors.ok) return acceptors;
    const around = { tree, acceptors: acceptors.value };
    const userIds = project.goalId
      ? [...peopleOfNested(project, around)]
      : [...project.peopleIds()];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    const { names } = named.value;
    const managers = new ProjectManagers(polis.value, names);
    return ok({
      polisName: polis.value.name,
      managers,
      acceptors: acceptors.value,
      names,
    });
  }

  protected async execute(
    _input: Input,
    { project, tree, polisName, managers, acceptors, names }: Loaded & Fetched,
  ) {
    const {
      polisId,
      managerId,
      acceptorId,
      closed,
      stages,
      dropped,
      ...details
    } = project.details();
    return ok({
      ...details,
      polis: { polisId, name: polisName },
      ...managers.of({ managerId, ownPolisId: project.ownPolisId }),
      acceptor: acceptorId ? names.person(acceptorId) : undefined,
      acceptorLeft: acceptorId ? !acceptors.includes(acceptorId) : undefined,
      closed: shownClosing(closed, names),
      stages: stages.map((stage) => ({
        ...stage,
        started: signed(stage.started, names),
        returned: signed(stage.returned, names),
        submission: signed(stage.submission, names),
        acceptance: signed(stage.acceptance, names),
      })),
      dropped: dropped.map((stage) => ({
        ...stage,
        started: signed(stage.started, names),
        returned: signed(stage.returned, names),
        by: names.person(stage.by),
      })),
      goals: tree.count(project.uuid),
      nested: nestedRow(project, { tree, managers, acceptors, names }),
    });
  }
}
