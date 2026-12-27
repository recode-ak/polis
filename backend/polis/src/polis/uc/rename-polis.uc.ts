import {
  type PolisAr,
  PolisErrors,
  type PolisModuleDef,
  RenamePolisUcDef,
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

type Input = ParsedInputOf<typeof RenamePolisUcDef>;

/**
 * Контекст права `canOrganize` и правил `sentByOwner`, `nameFree`: остальные —
 * у того же родителя, без своей.
 */
type Loaded = LedPolis & {
  readonly name: string;
  readonly others: readonly PolisAr[];
};

export class RenamePolisUc extends UseCaseFromDef<
  typeof RenamePolisUcDef,
  PolisDeps,
  Loaded
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(RenamePolisUcDef, deps, module);
  }

  protected async load(
    { polisId, name }: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    const polis = await this.resolve.polisRepo.findById(polisId);
    if (!polis) return PolisErrors.NOT_FOUND.err({ polisId });
    const all = await this.resolve.polisRepo.findAll();
    const others = all.filter(
      ({ uuid, parentId }) => uuid !== polisId && parentId === polis.parentId,
    );
    return ok({ polis, app: trace.channel?.name, name, others });
  }

  protected async execute(
    { name }: Input,
    { polis }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const res = polis.rename(name, this.subject(caller).uuid, this.now());
    if (!res.ok) return res;
    uow.register(polis, this.resolve.polisRepo);
    return ok({});
  }
}
