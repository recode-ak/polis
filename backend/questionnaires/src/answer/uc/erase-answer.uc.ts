import {
  type AnswerAr,
  AnswerErrors,
  EraseAnswerUcDef,
  type QuestionnairesModuleDef,
} from '@polis/domain/questionnaires';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { QuestionnairesDeps } from '../../questionnaires.module';
import {
  type AskedAccess,
  askedAccess,
  checkAsked,
  checkRoundApp,
} from '../../round/asked-access';

type Input = ParsedInputOf<typeof EraseAnswerUcDef>;
type Fetched = { readonly known: AnswerAr | undefined };

export class EraseAnswerUc extends UseCaseFromDef<
  typeof EraseAnswerUcDef,
  QuestionnairesDeps,
  AskedAccess,
  Identified,
  Fetched
> {
  constructor(
    deps: QuestionnairesDeps,
    module: typeof QuestionnairesModuleDef,
  ) {
    super(EraseAnswerUcDef, deps, module);
  }

  protected async load({ askedId }: Input) {
    return askedAccess(this.resolve.roundRepo, askedId);
  }

  protected override async fetch(
    { askedId }: Input,
    loaded: AskedAccess,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const fromHere = checkRoundApp(loaded, trace);
    if (!fromHere.ok) return fromHere;
    const mine = checkAsked(loaded, caller);
    if (!mine.ok) return mine;
    return ok({ known: await this.resolve.answerRepo.findById(askedId) });
  }

  protected async execute(
    { askedId }: Input,
    { round, asked, known }: AskedAccess & Fetched,
    uow: UnitOfWork,
  ) {
    const at = this.now();
    // Черновик, пока круг идёт, снимают через saveAnswer.
    if (!asked.finished && !round.ended(at))
      return AnswerErrors.NOT_FINISHED.err();
    if (known) {
      known.erase(at);
      uow.register(known, this.resolve.answerRepo);
    }
    return ok(round.whoseAnswer(askedId));
  }
}
