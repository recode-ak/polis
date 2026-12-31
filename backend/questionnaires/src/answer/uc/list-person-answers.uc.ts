import {
  type AnswerAr,
  ListPersonAnswersUcDef,
  type Mention,
  type QuestionnairesModuleDef,
  type RoundAr,
  shownOf,
  speakerOf,
  toldAbout,
} from '@polis/domain/questionnaires';
import { onPage, pageOf } from '@polis/kernel';
import { ok, type Timestamp } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { QuestionnairesDeps } from '../../questionnaires.module';

type Input = ParsedInputOf<typeof ListPersonAnswersUcDef>;
type Found = { readonly round: RoundAr; readonly mention: Mention };
type Loaded = {
  readonly at: Timestamp;
  readonly total: number;
  readonly found: readonly Found[];
  /** Ответы только этой страницы. */
  readonly answers: readonly AnswerAr[];
};

export class ListPersonAnswersUc extends UseCaseFromDef<
  typeof ListPersonAnswersUcDef,
  QuestionnairesDeps,
  Loaded
> {
  constructor(
    deps: QuestionnairesDeps,
    module: typeof QuestionnairesModuleDef,
  ) {
    super(ListPersonAnswersUcDef, deps, module);
  }

  protected async load(input: Input) {
    const { roundRepo, answerRepo } = this.resolve;
    const at = this.now();
    const rounds = await roundRepo.findWithAnswers(input, at);
    const all = rounds.flatMap((round) =>
      round.saidAbout(input).map((mention) => ({ round, mention })),
    );
    const found = onPage(all, input);
    const answers = await answerRepo.findByIds(
      found.map(({ mention }) => mention.askedId),
    );
    return ok({ at, total: all.length, found, answers });
  }

  protected async execute(input: Input, loaded: Loaded) {
    const { total, found } = loaded;
    const items = found.flatMap((each) => recordOf(each, loaded, input));
    return ok(pageOf(items, input, total));
  }
}

/** Запись об одном человеке. Нечего показать — случай невозможный, и её нет. */
function recordOf(
  { round, mention }: Found,
  { answers, at }: Pick<Loaded, 'answers' | 'at'>,
  { asCodes }: Pick<Input, 'asCodes'>,
) {
  const { askedId, personId, as } = mention;
  const { roundId, polisId, occasion, refs, personal, closed } =
    round.details(at);
  const row = round.askedAt(askedId);
  if (!row?.asked.finished || !closed) return [];
  const { asked } = row;
  const author = speakerOf(asked);
  const self = author.personId === personId;
  const shown = shownOf(
    asked,
    answers.find(({ uuid }) => uuid === askedId),
  );
  const { revisedAt, erasedAt } = shown;
  const [ownWord] = round.ownWords
    .filter((each) => each.personId === personId)
    .map(({ personId: _, ...word }) => word);
  const count = round.countAbout().find((each) => each.personId === personId);
  return [
    {
      ...{ roundId, askedId, polisId, occasion, refs, personId, as },
      ...(personal && { personal }),
      ...(self && { self: true as const }),
      author,
      ...(asked.wordsOf && { recordedBy: asked.personId }),
      // Названы метки — слов из части о себе нет.
      said: toldAbout(row, shown, { personId, self: self && !asCodes }),
      finishedAt: row.asked.finished.at,
      ...{ revisedAt, erasedAt, ownWord },
      asked: count?.asked ?? 0,
      answered: count?.answered ?? 0,
      closedAt: closed.at,
      ...(round.isImported && { imported: true as const }),
    },
  ];
}
