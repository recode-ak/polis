// Вход пакета реализации users для корня сборки (ARC-07, D-52): фабрика
// модуля и репозитории. UC, ER и Job снаружи не видны.
export { UserJsonRepo } from './infra/user.json-repo';
export type { UserRepo } from './user/user.repo';
export { createUsersModule, type UsersDeps } from './users.module';
// gen:exports
