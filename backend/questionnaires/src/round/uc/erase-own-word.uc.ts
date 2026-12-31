import {
  EraseOwnWordUcDef,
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
import { type RoundAccess, roundAccess } from '../asked-access';

type Input = ParsedInputOf<typeof EraseOwnWordUcDef>;

export class EraseOwnWordUc extends UseCaseFromDef<
  typeof EraseOwnWordUcDef,
  QuestionnairesDeps,
  RoundAccess,
  Identified
> {
  constructor(
    deps: QuestionnairesDeps,
    module: typeof QuestionnairesModuleDef,
  ) {
    super(EraseOwnWordUcDef, deps, module);
  }

  protected async load(
    { roundId }: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    return roundAccess(this.resolve.roundRepo, roundId, trace);
  }

  protected async execute(
    _input: Input,
    { round }: RoundAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const personId = this.subject(caller).uuid;
    const res = round.eraseOwnWord(personId, this.now());
    if (!res.ok) return res;
    uow.register(round, this.resolve.roundRepo);
    return ok(round.whoseWord(personId));
  }
}
