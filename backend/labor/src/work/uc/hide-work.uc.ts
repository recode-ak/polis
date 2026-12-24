import { EraseWordsUcDef } from '@polis/domain/artifacts/contract';
import {
  HideWorkUcDef,
  type LaborModuleDef,
  type WorkAr,
  WorkErrors,
} from '@polis/domain/labor';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { LaborDeps } from '../../labor.module';

type Input = ParsedInputOf<typeof HideWorkUcDef>;
type Loaded = { readonly work: WorkAr };

export class HideWorkUc extends UseCaseFromDef<
  typeof HideWorkUcDef,
  LaborDeps,
  Loaded
> {
  constructor(deps: LaborDeps, module: typeof LaborModuleDef) {
    super(HideWorkUcDef, deps, module);
  }

  protected async load({ workId }: Input) {
    const work = await this.resolve.workRepo.findById(workId);
    return work ? ok({ work }) : WorkErrors.NOT_FOUND.err({ workId });
  }

  /**
   * Сосед стирает раньше, чем запишется своё: без этого «скрыто» говорило бы о
   * словах, которые ещё лежат. Сбой между ними лечит повтор.
   */
  protected async execute(
    { workId }: Input,
    { work }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const res = work.hide(this.now());
    if (!res.ok) return res;
    uow.register(work, this.resolve.workRepo);
    const { sessionId } = work;
    const input = { sessionId, workId };
    const erased = await this.call(EraseWordsUcDef, input, caller, trace);
    return erased.ok ? ok({}) : erased;
  }
}
