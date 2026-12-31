import {
  type QuestionnairesModuleDef,
  SayOwnWordUcDef,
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

type Input = ParsedInputOf<typeof SayOwnWordUcDef>;

export class SayOwnWordUc extends UseCaseFromDef<
  typeof SayOwnWordUcDef,
  QuestionnairesDeps,
  RoundAccess,
  Identified
> {
  constructor(
    deps: QuestionnairesDeps,
    module: typeof QuestionnairesModuleDef,
  ) {
    super(SayOwnWordUcDef, deps, module);
  }

  protected async load(
    { roundId }: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    return roundAccess(this.resolve.roundRepo, roundId, trace);
  }

  protected async execute(
    { text }: Input,
    { round }: RoundAccess,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const personId = this.subject(caller).uuid;
    const res = round.sayOwnWord({ personId, text }, this.now());
    if (!res.ok) return res;
    const { changed } = res.value;
    if (changed) uow.register(round, this.resolve.roundRepo);
    return ok({ ...round.whoseWord(personId), changed });
  }
}
