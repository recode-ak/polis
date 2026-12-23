import { UsersModuleDef } from '@polis/domain/users';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import { GetPeopleUc } from './user/uc/get-people.uc';
import type { UserRepo } from './user/user.repo';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`) + репозитории. */
export type UsersDeps = ModuleDeps & {
  readonly userRepo: UserRepo;
  // gen:deps
};

/** Карта «Def → класс» модуля users (API-05). */
export const usersMap = {
  useCases: {
    getPeople: GetPeopleUc,
    // gen:defs:useCases
  },
  reactions: {
    // gen:defs:reactions
  },
  jobs: {
    // gen:defs:jobs
  },
} satisfies ModuleMap<typeof UsersModuleDef, UsersDeps, Identified>;

/** Модуль users с зависимостями — для сборки приложения. */
export function createUsersModule(deps: UsersDeps) {
  return new ModuleFromDef<typeof UsersModuleDef, UsersDeps, Identified>(
    UsersModuleDef,
    usersMap,
    deps,
  );
}
