import {
  cleanTrap,
  RecordTrapUcDef,
  TrapAr,
  TrapErrors,
  TrapSearch,
  type TrapsModuleDef,
} from '@polis/domain/traps';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { TrapsDeps } from '../../traps.module';

type Input = ParsedInputOf<typeof RecordTrapUcDef>;
type Loaded = { readonly traps: TrapAr[] };

export class RecordTrapUc extends UseCaseFromDef<
  typeof RecordTrapUcDef,
  TrapsDeps,
  Loaded,
  Identified
> {
  constructor(deps: TrapsDeps, module: typeof TrapsModuleDef) {
    super(RecordTrapUcDef, deps, module);
  }

  /** «Другая» не сверяется: агент похожие уже видел. */
  protected async load({ another }: Input) {
    const { trapRepo } = this.resolve;
    return ok({ traps: another ? [] : await trapRepo.findActing() });
  }

  protected async execute(
    { another: _, ...said }: Input,
    { traps }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const { words, cut } = cleanTrap(said);
    const similar = TrapSearch.similar(traps, words);
    if (similar.length > 0) {
      return TrapErrors.SIMILAR.err({
        similar: similar.map((one) => one.found),
      });
    }
    const by = this.subject(caller).uuid;
    const uuid = crypto.randomUUID();
    const res = TrapAr.create({ uuid, by, ...words }, this.now());
    if (!res.ok) return res;
    uow.register(res.value, this.resolve.trapRepo);
    return ok({ no: res.value.no, cut });
  }
}
