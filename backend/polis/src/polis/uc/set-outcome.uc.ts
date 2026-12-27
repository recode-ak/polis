import {
  PolisErrors,
  type PolisModuleDef,
  SetOutcomeUcDef,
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
import { checkAlone, type LedPolis, ownerAlone } from '../led-polis';

type Input = ParsedInputOf<typeof SetOutcomeUcDef>;

/** Контекст права `canOrganize` и правил `sentByOwner` и `ownerNamed`. */
type Loaded = LedPolis & { readonly happened?: Happened };

export class SetOutcomeUc extends UseCaseFromDef<
  typeof SetOutcomeUcDef,
  PolisDeps,
  Loaded
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(SetOutcomeUcDef, deps, module);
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

  /** Без человека — только хозяин; человека проверяет право. */
  protected override checkPolicy(led: Loaded, caller: Caller<Identified>) {
    return caller.person() === undefined
      ? checkAlone(led, caller)
      : super.checkPolicy(led, caller);
  }

  protected async execute(
    { polisId: _, ...decision }: Input,
    led: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const { polis } = led;
    const by = ownerAlone(led, caller) ?? this.subject(caller).uuid;
    const res = polis.setOutcome(decision, by, this.now());
    if (!res.ok) return res;
    uow.register(polis, this.resolve.polisRepo);
    return ok({});
  }
}
