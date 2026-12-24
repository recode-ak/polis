import {
  CorrectWordsUcDef,
  type ProjectAr,
  ProjectErrors,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';

type Input = ParsedInputOf<typeof CorrectWordsUcDef>;

/** Контекст права `canCorrect`. */
type Loaded = { readonly project: ProjectAr; readonly record: number };

export class CorrectWordsUc extends UseCaseFromDef<
  typeof CorrectWordsUcDef,
  ProjectsDeps,
  Loaded
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(CorrectWordsUcDef, deps, module);
  }

  /** Нет такой записи — отказ до права: иначе опечатка звучала бы как «чужое». */
  protected async load({ projectId, record }: Input) {
    const project = await this.resolve.projectRepo.findById(projectId);
    if (!project) return ProjectErrors.NOT_FOUND.err({ projectId });
    return project.hasRecord(record)
      ? ok({ project, record })
      : ProjectErrors.RECORD_NOT_FOUND.err({ record });
  }

  protected async execute(
    { record, field, text }: Input,
    { project }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const input = { record, field, text };
    const res = project.correctWords(input, by, this.now());
    if (!res.ok) return res;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
