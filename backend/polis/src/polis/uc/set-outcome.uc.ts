import {
  type PolisAr,
  PolisErrors,
  type PolisModuleDef,
  SetOutcomeUcDef,
} from '@polis/domain/polis';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';

type Input = ParsedInputOf<typeof SetOutcomeUcDef>;

/** Контекст права `canOrganize`. */
type Loaded = { readonly polis: PolisAr };

export class SetOutcomeUc extends UseCaseFromDef<
  typeof SetOutcomeUcDef,
  PolisDeps,
  Loaded
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(SetOutcomeUcDef, deps, module);
  }

  protected async load({ polisId }: Input) {
    const polis = await this.resolve.polisRepo.findById(polisId);
    return polis ? ok({ polis }) : PolisErrors.NOT_FOUND.err({ polisId });
  }

  protected async execute(
    { personId, outcome, basis }: Input,
    { polis }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const decision = { personId, outcome, basis };
    const res = polis.setOutcome(decision, by, this.now());
    if (!res.ok) return res;
    uow.register(polis, this.resolve.polisRepo);
    return ok({});
  }
}
