import {
  PolisErrors,
  type PolisModuleDef,
  SetOutcomeUcDef,
} from '@polis/domain/polis';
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

/** Контекст права `canOrganize` и правила `sentByOwner`. */
type Loaded = LedPolis;

export class SetOutcomeUc extends UseCaseFromDef<
  typeof SetOutcomeUcDef,
  PolisDeps,
  Loaded
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(SetOutcomeUcDef, deps, module);
  }

  protected async load(
    { polisId }: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    const polis = await this.resolve.polisRepo.findById(polisId);
    return polis
      ? ok({ polis, app: trace.channel?.name })
      : PolisErrors.NOT_FOUND.err({ polisId });
  }

  /** Без человека — только хозяин; человека проверяет право. */
  protected override checkPolicy(led: Loaded, caller: Caller<Identified>) {
    return caller.person() === undefined
      ? checkAlone(led, caller)
      : super.checkPolicy(led, caller);
  }

  protected async execute(
    { personId, outcome, basis }: Input,
    led: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const { polis } = led;
    const by = ownerAlone(led, caller) ?? this.subject(caller).uuid;
    const decision = { personId, outcome, basis };
    const res = polis.setOutcome(decision, by, this.now());
    if (!res.ok) return res;
    uow.register(polis, this.resolve.polisRepo);
    return ok({});
  }
}
