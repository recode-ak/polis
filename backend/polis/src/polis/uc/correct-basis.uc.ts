import {
  CorrectBasisUcDef,
  type PolisAr,
  PolisErrors,
  PolisInputFields,
  type PolisModuleDef,
} from '@polis/domain/polis';
import { CoreErrors, IssueText, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import * as v from 'valibot';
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
    const fits = CorrectBasisUc.checkBasis(polis.isLeaderChange(record), basis);
    if (!fits.ok) return fits;
    const res = polis.correctBasis({ record, basis }, this.now());
    if (!res.ok) return res;
    uow.register(polis, this.resolve.polisRepo);
    return ok({});
  }

  /**
   * Подходит ли основание записи так, как подошло бы действию, которое её
   * сделало; нет — тот же отказ, что дал бы вход.
   */
  private static checkBasis(isLeaderChange: boolean, basis: string) {
    const { leaderBasis, basis: line } = PolisInputFields;
    const field = isLeaderChange ? leaderBasis : line;
    const parsed = v.safeParse(field, basis);
    if (parsed.success) return ok();
    const issues = parsed.issues.map((issue) => ({
      path: 'basis',
      message: IssueText.of(field, issue),
    }));
    return CoreErrors.INPUT_VALIDATION.err({ issues });
  }
}
