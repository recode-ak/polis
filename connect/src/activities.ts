/** Вход `open-polis/activities`: договор модуля «Мероприятия» — то, что зовут из операций. */
export {
  ActivityErrors,
  ExternalActivitiesModuleDef as ActivitiesModuleDef,
  ExternalCloseActivityUcDef as CloseActivityUcDef,
  ExternalEditActivityUcDef as EditActivityUcDef,
  ExternalGetActivityUcDef as GetActivityUcDef,
  ExternalInviteToActivityUcDef as InviteToActivityUcDef,
  ExternalListActivitiesUcDef as ListActivitiesUcDef,
  ExternalMarkActivityUcDef as MarkActivityUcDef,
  ExternalOpenActivityUcDef as OpenActivityUcDef,
} from '@polis/domain/activities/contract';
export { PolisErrors } from '@polis/domain/polis/contract';
export { ProjectErrors, TaskErrors } from '@polis/domain/projects/contract';
