import {
  AnswerAr,
  AnswerErrors,
  type QuestionnairesModuleDef,
  ReviseAnswerUcDef,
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

type Input = ParsedInputOf<typeof ReviseAnswerUcDef>;
type Fetched = { readonly known: AnswerAr | undefined };

export class ReviseAnswerUc extends UseCaseFromDef<
  typeof ReviseAnswerUcDef,
  QuestionnairesDeps,
  AskedAccess,
  Identified,
  Fetched
> {
  constructor(
    deps: QuestionnairesDeps,
    module: typeof QuestionnairesModuleDef,
  ) {
    super(ReviseAnswerUcDef, deps, module);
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
    { askedId, said, ...place }: Input,
    { round, asked, sheet, known }: AskedAccess & Fetched,
    uow: UnitOfWork,
  ) {
    if (!asked.finished) return AnswerErrors.NOT_FINISHED.err();
    const at = this.now();
    const row = { askedId, roundId: round.uuid };
    const found = known ? ok(known) : AnswerAr.create(row, at);
    if (!found.ok) return found;
    const answer = found.value;
    const questions = { sheet, people: asked.people };
    const res = answer.revise(questions, { place, said }, at);
    if (!res.ok) return res;
    const { changed } = res.value;
    if (changed) {
      round.reviseAbout(askedId, answer.everTold, at);
      const { answerRepo, roundRepo } = this.resolve;
      uow.register(answer, answerRepo);
      uow.register(round, roundRepo);
    }
    return ok({ ...round.whoseAnswer(askedId), changed });
  }
}
