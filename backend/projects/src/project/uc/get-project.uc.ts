import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import {
  type Acceptors,
  GetProjectUcDef,
  type ProjectAr,
  ProjectErrors,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { acceptorsOf } from '../project-access';
import { managingCompany, ProjectManagers } from '../project-manager';
import { shownClosing } from '../project-view';

type Input = ParsedInputOf<typeof GetProjectUcDef>;
type Loaded = { readonly project: ProjectAr };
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
    const project = await this.resolve.projectRepo.findById(projectId);
    return project
      ? ok({ project })
      : ProjectErrors.NOT_FOUND.err({ projectId });
  }

  protected override async fetch(
    _input: Input,
    { project }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const { polisId, ownPolisId, acceptorId } = project;
    // `nested`: свой полис дела мог стать компанией, а кто ведёт вложенную, без
    // него не говорят.
    const input = { polisId, nested: true };
    const polis = await this.call(GetPolisUcDef, input, caller, trace);
    if (!polis.ok) return polis;
    const acceptors = await acceptorsOf(
      managingCompany(polis.value, ownPolisId),
      ownPolisId ?? polisId,
      acceptorId,
      (about) => this.call(GetParticipantsUcDef, about, caller, trace),
    );
    if (!acceptors.ok) return acceptors;
    const userIds = [...project.peopleIds()];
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
    { project, polisName, managers, acceptors, names }: Loaded & Fetched,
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
    const signed = <T extends { readonly by: string }>(record?: T) =>
      record && { ...record, by: names.person(record.by) };
    return ok({
      ...details,
      polis: { polisId, name: polisName },
      ...managers.of({ managerId, ownPolisId: project.ownPolisId }),
      acceptor: acceptorId ? names.person(acceptorId) : undefined,
      acceptorLeft: acceptorId ? !acceptors.includes(acceptorId) : undefined,
      closed: shownClosing(closed, names),
      stages: stages.map((stage) => ({
        ...stage,
        started: signed(stage.started),
        returned: signed(stage.returned),
        submission: signed(stage.submission),
        acceptance: signed(stage.acceptance),
      })),
      dropped: dropped.map((stage) => ({
        ...stage,
        started: signed(stage.started),
        returned: signed(stage.returned),
        by: names.person(stage.by),
      })),
    });
  }
}
