import {
  type AnswerAr,
  courseOf,
  GetMyAnswerUcDef,
  NOTHING,
  type QuestionnairesModuleDef,
} from '@polis/domain/questionnaires';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { QuestionnairesDeps } from '../../questionnaires.module';
import {
  type AskedAccess,
  askedAccess,
  checkAsked,
} from '../../round/asked-access';

type Input = ParsedInputOf<typeof GetMyAnswerUcDef>;
type Fetched = { readonly answer: AnswerAr | undefined };

export class GetMyAnswerUc extends UseCaseFromDef<
  typeof GetMyAnswerUcDef,
  QuestionnairesDeps,
  AskedAccess,
  Identified,
  Fetched
> {
  constructor(
    deps: QuestionnairesDeps,
    module: typeof QuestionnairesModuleDef,
  ) {
    super(GetMyAnswerUcDef, deps, module);
  }

  protected async load({ askedId }: Input) {
    return askedAccess(this.resolve.roundRepo, askedId);
  }

  protected override async fetch(
    { askedId }: Input,
    loaded: AskedAccess,
    caller: Caller<Identified>,
  ) {
    const mine = checkAsked(loaded, caller);
    if (!mine.ok) return mine;
    return ok({ answer: await this.resolve.answerRepo.findById(askedId) });
  }

  protected async execute(
    { askedId }: Input,
    { round, asked, sheet, answer }: AskedAccess & Fetched,
  ) {
    const { people, wordsOf, finished } = asked;
    const { said, picked } = answer ?? NOTHING;
    const { lastSavedAt, erasedAt } = answer ?? {};
    const told = { said, picked, lastSavedAt, finished, erasedAt };
    return ok({
      askedId,
      round: round.details(this.now()),
      ...{ sheet, people, wordsOf },
      answer: courseOf({ sheet, people }, told),
    });
  }
}
