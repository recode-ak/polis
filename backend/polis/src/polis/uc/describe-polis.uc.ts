import {
  DescribePolisUcDef,
  type PolisAr,
  PolisErrors,
  type PolisModuleDef,
} from '@polis/domain/polis';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';

type Input = ParsedInputOf<typeof DescribePolisUcDef>;

/** Контекст права `canOrganize`. */
type Loaded = { readonly polis: PolisAr };

export class DescribePolisUc extends UseCaseFromDef<
  typeof DescribePolisUcDef,
  PolisDeps,
  Loaded
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(DescribePolisUcDef, deps, module);
  }

  protected async load({ polisId }: Input) {
    const polis = await this.resolve.polisRepo.findById(polisId);
    return polis ? ok({ polis }) : PolisErrors.NOT_FOUND.err({ polisId });
  }

  protected async execute(
    { description }: Input,
    { polis }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const res = polis.describe(description, by, this.now());
    if (!res.ok) return res;
    uow.register(polis, this.resolve.polisRepo);
    return ok({});
  }
}
