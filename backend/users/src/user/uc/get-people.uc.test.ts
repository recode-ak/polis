import { beforeEach, describe, expect, it } from 'bun:test';
import { type UserArDef, UsersModuleDef } from '@polis/domain/users';
import { GuestCaller, type StateOf, SystemCaller, UserCaller } from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  TEST_TRACE,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import { UserRepoFake } from '../user.repo.fake';
import { GetPeopleUc } from './get-people.uc';

// Справочник для других модулей: имена по идентификаторам; человеку и гостю
// закрыт — имя не члена узнать нельзя.

const VERA = testUuid('vera');
const NURBOLAT = testUuid('nurbolat');
const STRANGER = testUuid('stranger');
const T0 = Date.UTC(2026, 11, 23);

const system = new SystemCaller(
  { kind: 'useCase', module: 'polis', name: 'getPolis' },
  new GuestCaller(),
);

const row = (uuid: string, name: string): StateOf<typeof UserArDef> => ({
  uuid,
  name,
  createdAt: T0,
  updatedAt: T0,
  version: 0,
});

let uc: GetPeopleUc;
beforeEach(() => {
  uc = new GetPeopleUc(
    {
      app: testAppContext({ at: T0 }).app,
      facades: new ModuleFacades(),
      userRepo: new UserRepoFake().seed(
        row(NURBOLAT, 'Нурболат'),
        row(VERA, 'Вера'),
      ),
    },
    UsersModuleDef,
  );
});

describe('GetPeopleUc', () => {
  it('известные — uuid и имя, неизвестные названы; повтор — один раз', async () => {
    const personIds = [VERA, STRANGER, VERA, STRANGER];

    const res = await uc.handle({ personIds }, system, TEST_TRACE);

    expect(expectOk(res)).toEqual({
      people: [{ uuid: VERA, name: 'Вера' }],
      unknown: [STRANGER],
    });
  });

  it('гость и человек — UNAUTHORIZED', async () => {
    for (const caller of [
      new GuestCaller(),
      new UserCaller({ uuid: NURBOLAT }),
    ]) {
      const res = await uc.handle({ personIds: [VERA] }, caller, TEST_TRACE);
      expectErr(res, 'UNAUTHORIZED');
    }
  });
});
