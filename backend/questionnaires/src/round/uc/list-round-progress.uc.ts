import {
  type AnswerAr,
  courseOf,
  ListRoundProgressUcDef,
  NOTHING,
  type QuestionnairesModuleDef,
  type RoundAr,
} from '@polis/domain/questionnaires';
import {
  type Caller,
  CoreErrors,
  type Identified,
  ok,
  type Timestamp,
} from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { QuestionnairesDeps } from '../../questionnaires.module';

type Input = ParsedInputOf<typeof ListRoundProgressUcDef>;
type Loaded = {
  readonly at: Timestamp;
  readonly found: readonly {
    readonly round: RoundAr;
    readonly answers: readonly AnswerAr[];
  }[];
};

export class ListRoundProgressUc extends UseCaseFromDef<
  typeof ListRoundProgressUcDef,
  QuestionnairesDeps,
  Loaded,
  Identified
> {
  constructor(
    deps: QuestionnairesDeps,
    module: typeof QuestionnairesModuleDef,
  ) {
    super(ListRoundProgressUcDef, deps, module);
  }

  protected async load(
    _input: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    const app = trace.channel?.name;
    if (app === undefined) {
      return CoreErrors.ACCESS_DENIED.err({
        rule: 'roundApp',
        denyMessage:
          'Ход кругов отдаётся приложению, которое их открыло: спроси из него, с его подписью.',
      });
    }
    const { roundRepo, answerRepo } = this.resolve;
    const at = this.now();
    const rounds = await roundRepo.findOpenOf(app, at);
    const found = await Promise.all(
      rounds.map(async (round) => ({
        round,
        answers: await answerRepo.findByRound(round.uuid),
      })),
    );
    return ok({ at, found });
  }

  protected async execute(_input: Input, { at, found }: Loaded) {
    return ok({ items: found.map((each) => progressOf(each, at)) });
  }
}

/** Строка круга; сами слова в неё не попадают. */
function progressOf(
  { round, answers }: Loaded['found'][number],
  at: Timestamp,
) {
  const { app: _, closed: __, ...details } = round.details(at);
  return {
    ...details,
    ...(round.isImported && { imported: true as const }),
    asked: round.rows.map(({ asked, sheet }) => {
      const { askedId, personId, people, finished } = asked;
      // Что с законченным ответом делали потом, до конца круга не видно.
      if (finished) {
        const done = { state: 'finished' as const, lastSavedAt: finished.at };
        return { askedId, personId, ...done, left: 0 };
      }
      const answer = answers.find(({ uuid }) => uuid === askedId);
      const { said, picked } = answer ?? NOTHING;
      const lastSaved = answer?.lastSavedAt;
      const told = { said, picked, lastSavedAt: lastSaved };
      const { state, lastSavedAt, left } = courseOf({ sheet, people }, told);
      return { askedId, personId, state, lastSavedAt, left };
    }),
  };
}
