import {
  EndParticipationUcDef,
  PolisErrors,
  type PolisModuleDef,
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

type Input = ParsedInputOf<typeof EndParticipationUcDef>;

/** Контекст права `canOrganize` и правила `sentByOwner`. */
type Loaded = LedPolis;

export class EndParticipationUc extends UseCaseFromDef<
  typeof EndParticipationUcDef,
  PolisDeps,
  Loaded
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(EndParticipationUcDef, deps, module);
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
    { personId, periodId, basis }: Input,
    led: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const { polis } = led;
    const by = ownerAlone(led, caller) ?? this.subject(caller).uuid;
    const end = { personId, periodId, basis };
    const res = polis.endParticipation(end, by, this.now());
    if (!res.ok) return res;
    uow.register(polis, this.resolve.polisRepo);
    return ok({});
  }
}
