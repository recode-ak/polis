/** Вход `open-polis/questionnaires`: договор модуля «Анкеты» — то, что зовут из операций. */
export { PolisErrors } from '@polis/domain/polis/contract';
export {
  AnswerErrors,
  ExternalCloseRoundUcDef as CloseRoundUcDef,
  ExternalEraseAnswerUcDef as EraseAnswerUcDef,
  ExternalEraseOwnWordUcDef as EraseOwnWordUcDef,
  ExternalFinishAnswerUcDef as FinishAnswerUcDef,
  ExternalGetMyAnswerUcDef as GetMyAnswerUcDef,
  ExternalGetRoundUcDef as GetRoundUcDef,
  ExternalListPersonAnswersUcDef as ListPersonAnswersUcDef,
  ExternalListRoundProgressUcDef as ListRoundProgressUcDef,
  ExternalListRoundsUcDef as ListRoundsUcDef,
  ExternalMarkPeopleUcDef as MarkPeopleUcDef,
  ExternalOpenRoundUcDef as OpenRoundUcDef,
  ExternalQuestionnairesModuleDef as QuestionnairesModuleDef,
  ExternalReviseAnswerUcDef as ReviseAnswerUcDef,
  ExternalSaveAnswerUcDef as SaveAnswerUcDef,
  ExternalSayOwnWordUcDef as SayOwnWordUcDef,
  RoundErrors,
  RoundNoticeEvents,
} from '@polis/domain/questionnaires/contract';
