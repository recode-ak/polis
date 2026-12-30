import {
  CorrectWordsUcDef,
  type ProjectAr,
  ProjectErrors,
  type ProjectsModuleDef,
} from '@polis/domain/projects';
import { type ObjectRecord, RecordWords } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ProjectsDeps } from '../../projects.module';

type Input = ParsedInputOf<typeof CorrectWordsUcDef>;

/** Запись — для права `canCorrect`; `was` — её слова сейчас. */
type Loaded = {
  readonly project: ProjectAr;
  readonly record: ObjectRecord;
  readonly was: string | undefined;
  /** Откуда запрос — правилу `byPerson`. */
  readonly sender: { readonly app: string | undefined };
};

export class CorrectWordsUc extends UseCaseFromDef<
  typeof CorrectWordsUcDef,
  ProjectsDeps,
  Loaded
> {
  constructor(deps: ProjectsDeps, module: typeof ProjectsModuleDef) {
    super(CorrectWordsUcDef, deps, module);
  }

  /** Нет такой записи — отказ до права: иначе опечатка звучала бы как «чужое». */
  protected async load(
    { projectId, record: no, field }: Input,
    _: unknown,
    trace: Trace,
  ) {
    const project = await this.resolve.projectRepo.findById(projectId);
    if (!project) return ProjectErrors.NOT_FOUND.err({ projectId });
    const said = new RecordWords(await this.resolve.records.of(projectId));
    const record = said.record(no);
    return record
      ? ok({
          ...{ project, record, was: said.find(no, field)?.text },
          sender: { app: trace.channel?.name },
        })
      : ProjectErrors.RECORD_NOT_FOUND.err({ record: no });
  }

  protected async execute(
    { field, text }: Input,
    { project, record: { no }, was }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const correction = { record: no, field, was, text };
    const res = project.correctWords(correction, by, this.now());
    if (!res.ok) return res;
    uow.register(project, this.resolve.projectRepo);
    return ok({});
  }
}
