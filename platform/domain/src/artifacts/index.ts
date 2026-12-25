// API домена модуля artifacts для своего пакета реализации (включая контракт).

export * from './contract';
export { type LiveWork, liveWork } from './session/live-work';
export { pastTopics, TOPICS_MS } from './session/past-topics';
export { ProjectDirs } from './session/project-dirs';
export {
  type CreateSession,
  SessionAr,
  SessionArDef,
} from './session/session.ar';
export { type OpenTurn, SessionPart } from './session/session-part';
export type {
  PathAction,
  ReadPart,
  SaidNote,
  SaidReply,
  SessionLine,
  SessionSource,
} from './session/session-part.types';
export { WorkText } from './session/work-text';
// gen:exports
