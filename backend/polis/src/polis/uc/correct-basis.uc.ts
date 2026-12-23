import {
  CorrectBasisUcDef,
  type PolisAr,
  PolisErrors,
  type PolisModuleDef,
} from '@polis/domain/polis';
import { ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';

type Input = ParsedInputOf<typeof CorrectBasisUcDef>;

/** Контекст права `canCorrect`. */
type Loaded = { readonly polis: PolisAr; readonly record: number };

export class CorrectBasisUc extends UseCaseFromDef<
  typeof CorrectBasisUcDef,
  PolisDeps,
  Loaded
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(CorrectBasisUcDef, deps, module);
  }

  /** Нет такой записи — отказ до права: иначе опечатка звучала бы как «чужое». */
  protected async load({ polisId, record }: Input) {
    const polis = await this.resolve.polisRepo.findById(polisId);
    if (!polis) return PolisErrors.NOT_FOUND.err({ polisId });
    return polis.hasRecord(record)
      ? ok({ polis, record })
      : PolisErrors.RECORD_NOT_FOUND.err({ record });
  }

  protected async execute(
    { basis }: Input,
    { polis, record }: Loaded,
    uow: UnitOfWork,
  ) {
    const res = polis.correctBasis({ record, basis }, this.now());
    if (!res.ok) return res;
    uow.register(polis, this.resolve.polisRepo);
    return ok({});
  }
}
