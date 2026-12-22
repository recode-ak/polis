import { expect } from 'bun:test';
import { PolisAr, PolisModuleDef } from '@polis/domain/polis';
import {
  GetPeopleUcDef,
  type People,
  UsersModuleDef,
} from '@polis/domain/users/contract';
import { ok, UserCaller } from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectOk,
  StubFacade,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import type { PolisDeps } from '../../polis.module';
import { PolisRepoFake } from '../polis.repo.fake';

export const LEADER = testUuid('nurbolat');
export const VERA = testUuid('vera');
export const POLIS = testUuid('polis');
export const T0 = Date.UTC(2026, 11, 23);
export const T1 = Date.UTC(2027, 1, 1);

/** Чем нельзя дополнить вход команды о человеке: день, автор, плохое основание. */
export const REJECTED_DECISIONS: readonly object[] = [
  { at: 0 },
  { by: VERA },
  { basis: '   ' },
  { basis: 'причина\n  7  чужая строка' },
];

export const as = (uuid: string) => new UserCaller({ uuid });

/** Стенд операций модуля: справочник знает Нурболата и Веру. */
export class PolisUcStand {
  readonly module = PolisModuleDef;
  readonly repo = new PolisRepoFake();
  readonly users = new StubFacade(UsersModuleDef);
  readonly ctx = testAppContext({ at: T1 });
  readonly deps: PolisDeps = {
    app: this.ctx.app,
    facades: new ModuleFacades([this.users]),
    polisRepo: this.repo,
  };

  constructor() {
    this.know({ [LEADER]: 'Нурболат', [VERA]: 'Вера' });
  }

  /** Кого знает справочник: uuid → имя. */
  know(names: Readonly<Record<string, string>>): void {
    this.users.answer(GetPeopleUcDef, ({ personIds }) => {
      const people: People['people'] = [];
      const unknown: string[] = [];
      for (const uuid of personIds) {
        const name = names[uuid];
        if (name === undefined) unknown.push(uuid);
        else people.push({ uuid, name });
      }
      return ok({ people, unknown });
    });
  }

  /** Компания Нурболата, записанная раньше. */
  seed(name = 'u7-dev', uuid = POLIS): PolisAr {
    const polis = expectOk(
      PolisAr.create({ uuid, name, leaderId: LEADER }, T0),
    );
    this.repo.seed(polis.snapshot());
    return polis;
  }

  /** Компания, куда Вера уже принята, — записанная раньше. */
  seedWithVera(voice: boolean): PolisAr {
    const polis = this.seed();
    const vera = { personId: VERA, voice, basis: 'дизайн' };
    expectOk(polis.accept(vera, LEADER, T0));
    this.repo.seed(polis.snapshot());
    return polis;
  }

  /** Отказ ничего не оставил: ни записи компании, ни события. */
  expectNothingWritten(): void {
    expect(this.repo.saved).toEqual([]);
    expect(this.ctx.published).toEqual([]);
  }
}
