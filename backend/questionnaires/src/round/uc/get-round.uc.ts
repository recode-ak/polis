import {
  type AnswerAr,
  type AskedSheet,
  GetRoundUcDef,
  isAnswer,
  type QuestionnairesModuleDef,
  type RoundAr,
  RoundErrors,
} from '@polis/domain/questionnaires';
import { ok, type Timestamp } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { QuestionnairesDeps } from '../../questionnaires.module';

type Input = ParsedInputOf<typeof GetRoundUcDef>;
type Loaded = {
  readonly round: RoundAr;
  /** Один миг на весь ответ: срок не должен выйти посередине. */
  readonly at: Timestamp;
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
    const at = this.now();
    const isOpen = round.ended(at) === undefined;
    const answers = isOpen ? [] : await answerRepo.findByRound(roundId);
    return ok({ round, at, answers });
  }

  protected async execute(_input: Input, { round, at, answers }: Loaded) {
    const details = round.details(at);
    return ok({
      ...details,
      sheets: [...round.sheets],
      ...round.count(),
      ...(details.closed && {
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
function answerView({ asked }: AskedSheet, answer: AnswerAr | undefined) {
  const { askedId, personId, people, wordsOf, finished } = asked;
  const said = finished ? (answer?.said ?? []) : [];
  return {
    ...{ askedId, personId, sheet: asked.sheet, people, wordsOf },
    finishedAt: finished?.at,
    answered: finished?.answered ?? false,
    said: said.filter((each) => isAnswer(each.said)),
  };
}
