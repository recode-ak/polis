// Общее пакетов реализации (D-106 платформы): то, что нужно нескольким
// модулям и не говорит ни об одном из них.

/** Кто: сборка приложения. Зачем: перемены остаются событиями в одном файле. */
export { EventFile } from './event-file';
/** Кто: сборка без сервиса — компании в памяти. Зачем: то же без диска. */
export { EventMemory } from './event-memory';
/** Кто: разбор сессий и итог дня. Зачем: спросить модель, не зная какую. */
export type { LanguageModel } from './language-model';
/** Кто: сборка приложения. Зачем: модель из настроек запуска. */
export {
  OpenAiModel,
  type OpenAiModelOptions,
  type OpenAiModelSpec,
} from './open-ai.model';
/** Кто: «История». Зачем: записи объекта из событий. */
export type { LoggedRecord, RecordFile, RecordLog } from './record-log';
/** Кто: сборки. Зачем: записи — в прошлое, вести — приложениям. */
export { SplitOutbox } from './split-outbox';
/** Кто: хранилища модулей. Зачем: агрегаты в SQLite (D-PL-30). */
export { type SqliteColumns, SqliteRepo } from './sqlite-repo';
