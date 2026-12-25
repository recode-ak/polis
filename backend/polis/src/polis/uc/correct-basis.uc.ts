import {
  CorrectBasisUcDef,
  type PolisAr,
  PolisErrors,
  PolisInputFields,
  type PolisModuleDef,
} from '@polis/domain/polis';
import { type ObjectRecord, RecordWords } from '@polis/kernel';
import {
  type Caller,
  CoreErrors,
  type Identified,
  IssueText,
  ok,
} from 'dmg-core';
import {
  type ParsedInputOf,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import * as v from 'valibot';
import type { PolisDeps } from '../../polis.module';

type Input = ParsedInputOf<typeof CorrectBasisUcDef>;

/** Запись — для права `canCorrect`; `was` — её основание сейчас. */
type Loaded = {
  readonly polis: PolisAr;
  readonly record: ObjectRecord;
  readonly was: string | undefined;
};

export class CorrectBasisUc extends UseCaseFromDef<
  typeof CorrectBasisUcDef,
  PolisDeps,
  Loaded
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(CorrectBasisUcDef, deps, module);
  }

  /** Нет такой записи — отказ до права: иначе опечатка звучала бы как «чужое». */
  protected async load({ polisId, record: no }: Input) {
    const polis = await this.resolve.polisRepo.findById(polisId);
    if (!polis) return PolisErrors.NOT_FOUND.err({ polisId });
    const said = new RecordWords(await this.resolve.records.of(polisId));
    const record = said.record(no);
    return record
      ? ok({ polis, record, was: said.find(no, 'basis')?.text })
      : PolisErrors.RECORD_NOT_FOUND.err({ record: no });
  }

  protected async execute(
    { basis }: Input,
    { polis, record: { kind, no }, was }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const fits = CorrectBasisUc.checkBasis(kind === 'leaderChanged', basis);
    if (!fits.ok) return fits;
    const correction = { record: no, was, basis };
    const by = this.subject(caller).uuid;
    const res = polis.correctBasis(correction, by, this.now());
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
