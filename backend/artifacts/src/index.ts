// Вход пакета реализации artifacts для корня сборки (ARC-07, D-52): фабрика
// модуля, хранилище и читатели файлов. UC снаружи не видны.
export { type ArtifactsDeps, createArtifactsModule } from './artifacts.module';
export { SessionSqliteRepo } from './infra/session.sqlite-repo';
export { sessionReaders } from './infra/session-readers';
export type { SessionRepo } from './session/session.repo';
// gen:exports
