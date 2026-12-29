import {
  type LaborModuleDef,
  ListDoneWorkUcDef,
  type WorkAr,
} from '@polis/domain/labor';
import { type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { LaborDeps } from '../../labor.module';

type Input = ParsedInputOf<typeof ListDoneWorkUcDef>;
type Loaded = { readonly works: readonly ReturnType<WorkAr['details']>[] };

export class ListDoneWorkUc extends UseCaseFromDef<
  typeof ListDoneWorkUcDef,
  LaborDeps,
  Loaded,
  Identified
> {
  constructor(deps: LaborDeps, module: typeof LaborModuleDef) {
    super(ListDoneWorkUcDef, deps, module);
  }

  /** У скрытой слов нет, а были ли — уже не узнать: её отдают всегда. */
  protected async load(input: Input) {
    const works = (await this.named(input)).map((work) => work.details());
    return ok({
      works: works.filter(({ text, hiddenAt }) => text || hiddenAt),
    });
  }

  private named(input: Input): Promise<WorkAr[]> {
    const { workRepo } = this.resolve;
    const { projectIds = [], personId, workIds, ...period } = input;
    if (workIds) return workRepo.findByIds(workIds, period);
    if (personId) return workRepo.findByPerson(personId, period);
    return workRepo.findByProjects(projectIds, period);
  }

  protected async execute(_input: Input, { works }: Loaded) {
    return ok([...works]);
  }
}
