import {
  PolisErrors,
  type PolisModuleDef,
  SetVoicePathUcDef,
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

type Input = ParsedInputOf<typeof SetVoicePathUcDef>;

/** Контекст права `canOrganize` и правила `sentByOwner`. */
type Loaded = LedPolis;

export class SetVoicePathUc extends UseCaseFromDef<
  typeof SetVoicePathUcDef,
  PolisDeps,
  Loaded
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(SetVoicePathUcDef, deps, module);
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
    { text }: Input,
    { polis }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const res = polis.setVoicePath(text, this.subject(caller).uuid, this.now());
    if (!res.ok) return res;
    uow.register(polis, this.resolve.polisRepo);
    return ok({});
  }
}
