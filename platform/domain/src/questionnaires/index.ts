// API домена модуля questionnaires для своего пакета реализации (включая контракт).

export { AnswerAr, AnswerArDef } from './answer/answer.ar';
export { NOTHING, type Place } from './answer/answer.state';
export {
  checkWhole,
  courseOf,
  isAt,
  type Questions,
} from './answer/answer-course';
export { shownOf, toldAbout } from './answer/told-about';
export * from './contract';
export { onPage, pageOf } from './page';
export {
  type AskedSheet,
  type Mention,
  type OpenRound,
  RoundAr,
  RoundArDef,
  speakerOf,
  type TaskClosing,
  type WhoseAnswers,
} from './round/round.ar';
export type { Asked } from './round/round.state';
// gen:exports
