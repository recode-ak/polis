// API домена модуля questionnaires для своего пакета реализации (включая контракт).

export { AnswerAr, AnswerArDef } from './answer/answer.ar';
export { NOTHING } from './answer/answer.state';
export {
  checkWhole,
  courseOf,
  type Questions,
} from './answer/answer-course';
export { isAnswer } from './answer/said';
export * from './contract';
export {
  type AskedSheet,
  type OpenRound,
  RoundAr,
  RoundArDef,
  type TaskClosing,
} from './round/round.ar';
export type { Asked } from './round/round.state';
// gen:exports
