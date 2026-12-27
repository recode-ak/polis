import {
  EnterPolisUcDef,
  type PolisAr,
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

type Input = ParsedInputOf<typeof EnterPolisUcDef>;

/** Контекст права `canEnter` и правила `sentByOwner`: хозяин — самого полиса. */
type Loaded = LedPolis & { readonly parent: PolisAr };

export class EnterPolisUc extends UseCaseFromDef<
  typeof EnterPolisUcDef,
  PolisDeps,
  Loaded
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(EnterPolisUcDef, deps, module);
  }

  protected async load(
    { polisId }: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    const { polisRepo } = this.resolve;
    const polis = await polisRepo.findById(polisId);
    if (!polis) return PolisErrors.NOT_FOUND.err({ polisId });
    const { parentId } = polis;
    if (parentId === undefined) return PolisErrors.PARENT_ABSENT.err();
    const parent = await polisRepo.findById(parentId);
    return parent
      ? ok({ polis, parent, app: trace.channel?.name })
      : PolisErrors.NOT_FOUND.err({ polisId: parentId });
  }

  protected async execute(
    { basis }: Input,
    { polis, parent }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const from = { polisId: parent.uuid, name: parent.details().name };
    const by = this.subject(caller).uuid;
    const res = polis.enter({ from, basis }, by, this.now());
    if (!res.ok) return res;
    uow.register(polis, this.resolve.polisRepo);
    return ok({});
  }
}
