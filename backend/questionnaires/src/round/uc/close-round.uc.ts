import { CloseAppTaskUcDef } from '@polis/domain/projects/contract';
import {
  CloseRoundUcDef,
  type QuestionnairesModuleDef,
  type RoundAr,
  RoundErrors,
} from '@polis/domain/questionnaires';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { QuestionnairesDeps } from '../../questionnaires.module';
import { checkRoundApp } from '../asked-access';
import { settleTasks } from '../round-tasks';

type Input = ParsedInputOf<typeof CloseRoundUcDef>;
type Loaded = { readonly round: RoundAr };

export class CloseRoundUc extends UseCaseFromDef<
  typeof CloseRoundUcDef,
  QuestionnairesDeps,
  Loaded,
  Identified
> {
  constructor(
    deps: QuestionnairesDeps,
    module: typeof QuestionnairesModuleDef,
  ) {
    super(CloseRoundUcDef, deps, module);
  }

  protected async load(
    { roundId }: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    const round = await this.resolve.roundRepo.findById(roundId);
    if (!round) return RoundErrors.NOT_FOUND.err({ roundId });
    const fromHere = checkRoundApp({ round }, trace);
    return fromHere.ok ? ok({ round }) : fromHere;
  }

  protected async execute(
    { reason }: Input,
    { round }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const at = this.now();
    const res = round.close(reason, at);
    if (!res.ok) return res;
    uow.register(round, this.resolve.roundRepo);
    // Сначала конец, потом задачи: снятая без него не вернулась бы.
    const saved = await uow.commit();
    if (!saved.ok) return saved;

    const { logger } = this.resolve.app;
    await settleTasks(
      { round, logger },
      { close: (input) => this.call(CloseAppTaskUcDef, input, caller, trace) },
      at,
    );
    return ok(res.value);
  }
}
