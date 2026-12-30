import {
  AnswerAr,
  AnswerErrors,
  courseOf,
  NOTHING,
  type QuestionnairesModuleDef,
  SaveAnswerUcDef,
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

type Input = ParsedInputOf<typeof SaveAnswerUcDef>;
type Fetched = { readonly known: AnswerAr | undefined };

export class SaveAnswerUc extends UseCaseFromDef<
  typeof SaveAnswerUcDef,
  QuestionnairesDeps,
  AskedAccess,
  Identified,
  Fetched
> {
  constructor(
    deps: QuestionnairesDeps,
    module: typeof QuestionnairesModuleDef,
  ) {
    super(SaveAnswerUcDef, deps, module);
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
    const at = this.now();
    const open = round.ensureOpen(at);
    if (!open.ok) return open;
    if (asked.finished) return AnswerErrors.FINISHED.err();
    const row = { askedId, roundId: round.uuid };
    const found = known ? ok(known) : AnswerAr.create(row, at);
    if (!found.ok) return found;
    const answer = found.value;
    const questions = { sheet, people: asked.people };
    const res = answer.say(questions, { place, said }, at);
    if (!res.ok) return res;
    const { changed } = res.value;
    if (changed) uow.register(answer, this.resolve.answerRepo);
    return ok(courseOf(questions, known || changed ? answer : NOTHING));
  }
}
