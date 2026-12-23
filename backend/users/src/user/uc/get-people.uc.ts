import { GetPeopleUcDef, type UsersModuleDef } from '@polis/domain/users';
import { ok } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { UsersDeps } from '../../users.module';

type Input = ParsedInputOf<typeof GetPeopleUcDef>;

export class GetPeopleUc extends UseCaseFromDef<
  typeof GetPeopleUcDef,
  UsersDeps,
  undefined
> {
  constructor(deps: UsersDeps, module: typeof UsersModuleDef) {
    super(GetPeopleUcDef, deps, module);
  }

  protected async load() {
    return ok(undefined);
  }

  protected async execute({ personIds }: Input) {
    const asked = [...new Set(personIds)];
    const found = await this.resolve.userRepo.findMany(asked);
    const known = new Set(found.map((user) => user.uuid));
    return ok({
      people: found.map((user) => user.card()),
      unknown: asked.filter((uuid) => !known.has(uuid)),
    });
  }
}
