// Вход пакета реализации questionnaires для корня сборки (ARC-07, D-52):
// фабрика модуля и хранилища. UC снаружи не видны.
export type { AnswerRepo } from './answer/answer.repo';
export { AnswerSqliteRepo } from './infra/answer.sqlite-repo';
export { questionnairesStore } from './infra/questionnaires.store';
export { RoundSqliteRepo } from './infra/round.sqlite-repo';
export {
  createQuestionnairesModule,
  type QuestionnairesDeps,
} from './questionnaires.module';
export { type Exclusive, unlocked } from './round/job/exclusive';
export type { RoundRepo } from './round/round.repo';
// gen:exports
