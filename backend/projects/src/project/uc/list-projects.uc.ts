import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  ListProjectsUcDef,
  type ProjectAr,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';
import { ProjectManagers } from '../project-manager';

type Input = ParsedInputOf<typeof ListProjectsUcDef>;
type Loaded = {
  readonly projects: readonly ReturnType<ProjectAr['summary']>[];
};
type Fetched = {
  readonly managers: ProjectManagers;
  readonly names: PeopleNames;
};

export class ListProjectsUc extends UseCaseFromDef<
  typeof ListProjectsUcDef,
  ProjectsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(ListProjectsUcDef, deps, module);
  }

  protected async load({ polisId }: Input) {
    const projects = await this.resolve.projectRepo.findByPolis(polisId);
    return ok({ projects: projects.map((project) => project.summary()) });
  }

  protected override async fetch(
    { polisId }: Input,
    { projects }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    // `nested`: свой полис дела мог стать компанией, а кто ведёт вложенную, без
    // него не говорят.
    const input = { polisId, nested: true };
    const polis = await this.call(GetPolisUcDef, input, caller, trace);
    if (!polis.ok) return polis;
    const userIds = projects
      .flatMap(({ managerId, acceptorId, closed }) => [
        managerId,
        acceptorId,
        closed?.by,
      ])
      .filter((id) => id !== undefined);
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const named = PeopleAnswer.names(res);
    if (!named.ok) return named;
    const { names } = named.value;
    return ok({ managers: new ProjectManagers(polis.value, names), names });
  }

  /** В хранилище записанный проект уходит в конец: порядок — по заведению. */
  protected async execute(
    _input: Input,
    { projects, managers, names }: Loaded & Fetched,
  ) {
    return ok(
      projects
        .toSorted((a, b) => a.since - b.since)
        .map(({ since: _, managerId, acceptorId, closed, ...summary }) => ({
          ...summary,
          ...managers.of({ managerId, ownPolisId: summary.ownPolisId }),
          acceptor: acceptorId ? names.person(acceptorId) : undefined,
          closed: closed && { ...closed, by: names.person(closed.by) },
        })),
    );
  }
}
