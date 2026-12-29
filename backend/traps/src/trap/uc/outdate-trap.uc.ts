import {
  cleanTrap,
  OutdateTrapUcDef,
  type TrapAr,
  TrapErrors,
  type TrapsModuleDef,
} from '@polis/domain/traps';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { TrapsDeps } from '../../traps.module';

type Input = ParsedInputOf<typeof OutdateTrapUcDef>;
type Loaded = { readonly trap: TrapAr };

export class OutdateTrapUc extends UseCaseFromDef<
  typeof OutdateTrapUcDef,
  TrapsDeps,
  Loaded,
  Identified
> {
  constructor(deps: TrapsDeps, module: typeof TrapsModuleDef) {
    super(OutdateTrapUcDef, deps, module);
  }

  protected async load({ no }: Input) {
    const trap = await this.resolve.trapRepo.findByNo(no);
    return trap ? ok({ trap }) : TrapErrors.NOT_FOUND.err({ no });
  }

  protected async execute(
    { why }: Input,
    { trap }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const { words, cut } = cleanTrap({ why });
    const by = this.subject(caller).uuid;
    const res = trap.outdate(words.why, by, this.now());
    if (!res.ok) return res;
    uow.register(trap, this.resolve.trapRepo);
    return ok({ cut });
  }
}
