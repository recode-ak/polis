// Вход пакета реализации history для корня сборки (ARC-07, D-52): фабрика
// модуля и проверка записей для выкатки. Своего хранилища у неё нет, UC снаружи
// не виден.
export { checkRecords } from './history/check-records';
export { createHistoryModule, type HistoryDeps } from './history.module';
// gen:exports
