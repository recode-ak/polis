import {
  ExcludeMemberUcDef,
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
import type { LedPolis } from '../led-polis';

type Input = ParsedInputOf<typeof ExcludeMemberUcDef>;

/** Контекст права `canOrganize` и правила `sentByOwner`. */
type Loaded = LedPolis;

export class ExcludeMemberUc extends UseCaseFromDef<
  typeof ExcludeMemberUcDef,
  PolisDeps,
  Loaded
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(ExcludeMemberUcDef, deps, module);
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

  protected async execute(
    { personId, basis }: Input,
    { polis }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const res = polis.exclude({ personId, basis }, by, this.now());
    if (!res.ok) return res;
    uow.register(polis, this.resolve.polisRepo);
    return ok({});
  }
}
