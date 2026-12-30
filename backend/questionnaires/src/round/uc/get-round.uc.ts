import {
  type AnswerAr,
  type AskedSheet,
  GetRoundUcDef,
  isAnswer,
  type QuestionnairesModuleDef,
  type RoundAr,
  RoundErrors,
  saidInOrder,
} from '@polis/domain/questionnaires';
import { ok } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { QuestionnairesDeps } from '../../questionnaires.module';

type Input = ParsedInputOf<typeof GetRoundUcDef>;
type Loaded = {
  readonly round: RoundAr;
  /** Пока круг открыт, их не читаем: показать нечего. */
  readonly answers: readonly AnswerAr[];
};

export class GetRoundUc extends UseCaseFromDef<
  typeof GetRoundUcDef,
  QuestionnairesDeps,
  Loaded
> {
  constructor(
    deps: QuestionnairesDeps,
    module: typeof QuestionnairesModuleDef,
  ) {
    super(GetRoundUcDef, deps, module);
  }

  protected async load({ roundId }: Input) {
    const { roundRepo, answerRepo } = this.resolve;
    const round = await roundRepo.findById(roundId);
    if (!round) return RoundErrors.NOT_FOUND.err({ roundId });
    const answers = round.closed ? await answerRepo.findByRound(roundId) : [];
    return ok({ round, answers });
  }

  protected async execute(_input: Input, { round, answers }: Loaded) {
    return ok({
      ...round.details(),
      sheets: [...round.sheets],
      ...round.count(),
      ...(round.closed && {
        answers: round.rows.map((row) =>
          answerView(
            row,
            answers.find(({ uuid }) => uuid === row.asked.askedId),
          ),
        ),
        ownWords: [],
      }),
    });
  }
}

/** Спрошенный и его ответ; черновик незаконченного не раскрывается. */
function answerView(
  { asked, sheet }: AskedSheet,
  answer: AnswerAr | undefined,
) {
  const { askedId, personId, people, wordsOf, finished } = asked;
  const said = finished ? (answer?.said ?? []) : [];
  return {
    ...{ askedId, personId, sheet: asked.sheet, people, wordsOf },
    finishedAt: finished?.at,
    answered: finished?.answered ?? false,
    said: saidInOrder(
      { sheet, people },
      said.filter((each) => isAnswer(each.said)),
    ),
  };
}
