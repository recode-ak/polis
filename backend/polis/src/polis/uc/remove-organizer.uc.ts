import {
  PolisErrors,
  type PolisModuleDef,
  RemoveOrganizerUcDef,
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

type Input = ParsedInputOf<typeof RemoveOrganizerUcDef>;

/** Контекст права `canOrganize` и правила `sentByOwner`. */
type Loaded = LedPolis;

export class RemoveOrganizerUc extends UseCaseFromDef<
  typeof RemoveOrganizerUcDef,
  PolisDeps,
  Loaded
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(RemoveOrganizerUcDef, deps, module);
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
    const res = polis.removeOrganizer({ personId, basis }, by, this.now());
    if (!res.ok) return res;
    uow.register(polis, this.resolve.polisRepo);
    return ok({});
  }
}
