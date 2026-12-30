import { QuestionnairesModuleDef } from '@polis/domain/questionnaires';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import type { AnswerRepo } from './answer/answer.repo';
import { GetMyAnswerUc } from './answer/uc/get-my-answer.uc';
import { MarkPeopleUc } from './answer/uc/mark-people.uc';
import { SaveAnswerUc } from './answer/uc/save-answer.uc';
import type { RoundRepo } from './round/round.repo';
import { FinishAnswerUc } from './round/uc/finish-answer.uc';
import { GetRoundUc } from './round/uc/get-round.uc';
import { OpenRoundUc } from './round/uc/open-round.uc';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`) + репозитории. */
export type QuestionnairesDeps = ModuleDeps & {
  readonly roundRepo: RoundRepo;
  readonly answerRepo: AnswerRepo;
  // gen:deps
};

/** Карта «Def → класс» модуля questionnaires (API-05). */
export const questionnairesMap = {
  useCases: {
    openRound: OpenRoundUc,
    markPeople: MarkPeopleUc,
    saveAnswer: SaveAnswerUc,
    finishAnswer: FinishAnswerUc,
    getMyAnswer: GetMyAnswerUc,
    getRound: GetRoundUc,
    // gen:defs:useCases
  },
  reactions: {
    // gen:defs:reactions
  },
  jobs: {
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
