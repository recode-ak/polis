import {
  JoinPolisUcDef,
  PolisErrors,
  type PolisModuleDef,
} from '@polis/domain/polis';
import type { Happened } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';
import type { LedPolis } from '../led-polis';

type Input = ParsedInputOf<typeof JoinPolisUcDef>;

/** Полис, о котором действие, — контекст правил `sentByOwner` и `ownerNamed`. */
type Loaded = LedPolis & { readonly happened?: Happened };

export class JoinPolisUc extends UseCaseFromDef<
  typeof JoinPolisUcDef,
  PolisDeps,
  Loaded
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(JoinPolisUcDef, deps, module);
  }

  protected async load(
    { polisId, happened }: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    const polis = await this.resolve.polisRepo.findById(polisId);
    return polis
      ? ok({ polis, app: trace.channel?.name, happened })
      : PolisErrors.NOT_FOUND.err({ polisId });
  }

  protected async execute(
    { periodId = crypto.randomUUID(), happened }: Input,
    { polis }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const res = polis.join(periodId, by, this.now(), happened);
    if (!res.ok) return res;
    uow.register(polis, this.resolve.polisRepo);
    return ok({ periodId });
  }
}
