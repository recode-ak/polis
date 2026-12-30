/** Вход `open-polis/questionnaires`: договор модуля «Анкеты» — то, что зовут из операций. */
export { PolisErrors } from '@polis/domain/polis/contract';
export {
  AnswerErrors,
  ExternalFinishAnswerUcDef as FinishAnswerUcDef,
  ExternalGetMyAnswerUcDef as GetMyAnswerUcDef,
  ExternalGetRoundUcDef as GetRoundUcDef,
  ExternalMarkPeopleUcDef as MarkPeopleUcDef,
  ExternalOpenRoundUcDef as OpenRoundUcDef,
  ExternalQuestionnairesModuleDef as QuestionnairesModuleDef,
  ExternalSaveAnswerUcDef as SaveAnswerUcDef,
  RoundErrors,
  RoundNoticeEvents,
} from '@polis/domain/questionnaires/contract';
