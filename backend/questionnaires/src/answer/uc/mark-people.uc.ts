import {
  AnswerAr,
  AnswerErrors,
  courseOf,
  MarkPeopleUcDef,
  type QuestionnairesModuleDef,
} from '@polis/domain/questionnaires';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer } from '@polis/kernel';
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

type Input = ParsedInputOf<typeof MarkPeopleUcDef>;
type Fetched = { readonly known: AnswerAr | undefined };

export class MarkPeopleUc extends UseCaseFromDef<
  typeof MarkPeopleUcDef,
  QuestionnairesDeps,
  AskedAccess,
  Identified,
  Fetched
> {
  constructor(
    deps: QuestionnairesDeps,
    module: typeof QuestionnairesModuleDef,
  ) {
    super(MarkPeopleUcDef, deps, module);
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
    { askedId, ...marked }: Input,
    { round, asked, sheet, known }: AskedAccess & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
    trace: Trace,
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
    const strangers = answer.strangers(questions, marked);
    if (!strangers.ok) return strangers;
    const checked = await this.checkKnown(strangers.value, caller, trace);
    if (!checked.ok) return checked;
    const res = answer.mark(questions, marked, at);
    if (!res.ok) return res;
    if (res.value.changed) uow.register(answer, this.resolve.answerRepo);
    return ok(courseOf(questions, answer));
  }

  /** Сервис зовём, только когда есть о ком: отметить своих можно и без него. */
  private async checkKnown(
    userIds: string[],
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    if (userIds.length === 0) return ok();
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const people = PeopleAnswer.unknown(userIds, res);
    if (!people.ok) return people;
    const [personId] = people.value.unknown;
    return personId === undefined
      ? ok()
      : AnswerErrors.PERSON_UNKNOWN.err({ personId });
  }
}
