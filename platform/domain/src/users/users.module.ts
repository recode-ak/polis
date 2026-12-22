import { ModuleDef } from 'dmg-core';
import { GetPeopleUcDef } from './user/uc/get-people.uc';
import { UserArDef } from './user/user.ar';
// gen:defs:imports

/**
 * Паспорт модуля users. Пока обычный модуль со списком из файла; придёт
 * общий сервис пользователей (D-PL-21) — станет внешним, контракт прежний.
 */
export const UsersModuleDef = ModuleDef.define({
  name: 'users',
  label: 'Люди',
  description:
    'Справочник людей: кто есть и как зовут. До общего сервиса пользователей — список из файла; о компаниях не знает.',
  dependsOn: [
    // gen:defs:dependsOn
  ],
  aggregates: [
    UserArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    GetPeopleUcDef,
    // gen:defs:useCases
  ],
  reactions: [
    // gen:defs:reactions
  ],
  jobs: [
    // gen:defs:jobs
  ],
});
