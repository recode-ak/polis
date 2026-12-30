// API домена модуля questionnaires для своего пакета реализации (включая контракт).

export { AnswerAr, AnswerArDef } from './answer/answer.ar';
export { courseOf, type Questions, saidInOrder } from './answer/answer-course';
export { isAnswer } from './answer/said';
export * from './contract';
export {
  type AskedSheet,
  type OpenRound,
  RoundAr,
  RoundArDef,
} from './round/round.ar';
export type { Asked } from './round/round.state';
// gen:exports
