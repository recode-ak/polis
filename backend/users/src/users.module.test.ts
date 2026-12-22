import { describe, expect, it } from 'bun:test';
import { GetPeopleUcDef } from '@polis/domain/users';
import { GuestCaller, SystemCaller } from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectOk,
  TEST_TRACE,
  testAppContext,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { UserJsonRepo } from './infra/user.json-repo';
import { createUsersModule } from './users.module';

// Smoke модуля: собран на настоящем файле. Файл — как его пишут руками:
// без версии и дня изменения.

const VERA = testUuid('vera');
const dir = useTempDir('users-module-');

describe('createUsersModule', () => {
  it('dispatch: имя человека из файла, заполненного руками', async () => {
    const file = dir().file('users.user.json');
    await Bun.write(
      file,
      JSON.stringify([{ uuid: VERA, name: 'Вера', createdAt: 0 }]),
    );
    const module = createUsersModule({
      app: testAppContext().app,
      facades: new ModuleFacades(),
      userRepo: new UserJsonRepo(file),
    });

    const res = await module.dispatch(
      GetPeopleUcDef.command({ personIds: [VERA] }),
      new SystemCaller(
        { kind: 'useCase', module: 'polis', name: 'getPolis' },
        new GuestCaller(),
      ),
      TEST_TRACE,
    );

    expect(expectOk(res).people).toEqual([{ uuid: VERA, name: 'Вера' }]);
  });
});
