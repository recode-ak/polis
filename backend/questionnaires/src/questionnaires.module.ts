import { QuestionnairesModuleDef } from '@polis/domain/questionnaires';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import type { AnswerRepo } from './answer/answer.repo';
import { EraseAnswerUc } from './answer/uc/erase-answer.uc';
import { GetMyAnswerUc } from './answer/uc/get-my-answer.uc';
import { ListPersonAnswersUc } from './answer/uc/list-person-answers.uc';
import { MarkPeopleUc } from './answer/uc/mark-people.uc';
import { ReviseAnswerUc } from './answer/uc/revise-answer.uc';
import { SaveAnswerUc } from './answer/uc/save-answer.uc';
import { CloseDueRoundsJob } from './round/job/close-due-rounds.job';
import type { Exclusive } from './round/job/exclusive';
import type { RoundRepo } from './round/round.repo';
import { CloseRoundUc } from './round/uc/close-round.uc';
import { EraseOwnWordUc } from './round/uc/erase-own-word.uc';
import { FinishAnswerUc } from './round/uc/finish-answer.uc';
import { GetRoundUc } from './round/uc/get-round.uc';
import { ListRoundProgressUc } from './round/uc/list-round-progress.uc';
import { ListRoundsUc } from './round/uc/list-rounds.uc';
import { OpenRoundUc } from './round/uc/open-round.uc';
import { SayOwnWordUc } from './round/uc/say-own-word.uc';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`) + репозитории. */
export type QuestionnairesDeps = ModuleDeps & {
  readonly roundRepo: RoundRepo;
  readonly answerRepo: AnswerRepo;
  readonly exclusive: Exclusive;
  // gen:deps
};

/** Карта «Def → класс» модуля questionnaires (API-05). */
export const questionnairesMap = {
  useCases: {
    openRound: OpenRoundUc,
    markPeople: MarkPeopleUc,
    saveAnswer: SaveAnswerUc,
    finishAnswer: FinishAnswerUc,
    closeRound: CloseRoundUc,
    reviseAnswer: ReviseAnswerUc,
    eraseAnswer: EraseAnswerUc,
    sayOwnWord: SayOwnWordUc,
    eraseOwnWord: EraseOwnWordUc,
    getMyAnswer: GetMyAnswerUc,
    getRound: GetRoundUc,
    listRoundProgress: ListRoundProgressUc,
    listRounds: ListRoundsUc,
    listPersonAnswers: ListPersonAnswersUc,
    // gen:defs:useCases
  },
  reactions: {
    // gen:defs:reactions
  },
  jobs: {
    closeDueRounds: CloseDueRoundsJob,
    // gen:defs:jobs
  },
} satisfies ModuleMap<
  typeof QuestionnairesModuleDef,
  QuestionnairesDeps,
  Identified
>;

export function createQuestionnairesModule(deps: QuestionnairesDeps) {
  return new ModuleFromDef<
    typeof QuestionnairesModuleDef,
    QuestionnairesDeps,
    Identified
  >(QuestionnairesModuleDef, questionnairesMap, deps);
}
