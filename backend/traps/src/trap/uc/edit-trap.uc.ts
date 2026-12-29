import {
  cleanTrap,
  EditTrapUcDef,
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

type Input = ParsedInputOf<typeof EditTrapUcDef>;
type Loaded = { readonly trap: TrapAr };

export class EditTrapUc extends UseCaseFromDef<
  typeof EditTrapUcDef,
  TrapsDeps,
  Loaded,
  Identified
> {
  constructor(deps: TrapsDeps, module: typeof TrapsModuleDef) {
    super(EditTrapUcDef, deps, module);
  }

  protected async load({ no }: Input) {
    const trap = await this.resolve.trapRepo.findByNo(no);
    return trap ? ok({ trap }) : TrapErrors.NOT_FOUND.err({ no });
  }

  protected async execute(
    { no: _, ...said }: Input,
    { trap }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const { words, cut } = cleanTrap(said);
    const res = trap.edit(words, this.subject(caller).uuid, this.now());
    if (!res.ok) return res;
    uow.register(trap, this.resolve.trapRepo);
    return ok({ cut });
  }
}
