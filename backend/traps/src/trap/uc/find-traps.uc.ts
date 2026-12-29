import {
  FindTrapsUcDef,
  type TrapAr,
  TrapSearch,
  type TrapsModuleDef,
} from '@polis/domain/traps';
import { type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { TrapsDeps } from '../../traps.module';

type Loaded = { readonly traps: TrapAr[] };

export class FindTrapsUc extends UseCaseFromDef<
  typeof FindTrapsUcDef,
  TrapsDeps,
  Loaded,
  Identified
> {
  constructor(deps: TrapsDeps, module: typeof TrapsModuleDef) {
    super(FindTrapsUcDef, deps, module);
  }

  protected async load() {
    return ok({ traps: await this.resolve.trapRepo.findActing() });
  }

  protected async execute(
    { text, sure }: ParsedInputOf<typeof FindTrapsUcDef>,
    { traps }: Loaded,
  ) {
    const found = sure
      ? TrapSearch.sure(traps, text)
      : TrapSearch.find(traps, text);
    return ok(found.map((trap) => trap.found));
  }
}
