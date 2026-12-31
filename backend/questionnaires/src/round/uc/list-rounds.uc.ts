import {
  ListRoundsUcDef,
  type QuestionnairesModuleDef,
  type RoundAr,
} from '@polis/domain/questionnaires';
import { onPage, pageOf } from '@polis/kernel';
import { ok, type Timestamp } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { QuestionnairesDeps } from '../../questionnaires.module';

type Input = ParsedInputOf<typeof ListRoundsUcDef>;
type Loaded = {
  readonly at: Timestamp;
  readonly rounds: readonly RoundAr[];
};

export class ListRoundsUc extends UseCaseFromDef<
  typeof ListRoundsUcDef,
  QuestionnairesDeps,
  Loaded
> {
  constructor(
    deps: QuestionnairesDeps,
    module: typeof QuestionnairesModuleDef,
  ) {
    super(ListRoundsUcDef, deps, module);
  }

  protected async load(input: Input) {
    const at = this.now();
    const rounds = await this.resolve.roundRepo.findListed(input, at);
    return ok({ at, rounds });
  }

  protected async execute(input: Input, { at, rounds }: Loaded) {
    const rows = onPage(rounds, input).map((round) =>
      rowOf(round, at, input.askedPersonId),
    );
    return ok(pageOf(rows, input, rounds.length));
  }
}

/** Строка круга; пока он открыт, о ком он, не видно. */
function rowOf(round: RoundAr, at: Timestamp, askedPersonId?: string) {
  const details = round.details(at);
  const mine = round.asked.filter(({ personId }) => personId === askedPersonId);
  return {
    ...{ ...details, ...round.count() },
    ...(details.closed && { about: round.countAbout() }),
    ...(askedPersonId !== undefined && {
      mine: mine.map(({ askedId, finished }) => ({
        ...{ askedId, finishedAt: finished?.at },
      })),
    }),
  };
}
