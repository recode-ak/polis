import { beforeEach, describe, expect, it } from 'bun:test';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { CoreErrors, GuestCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { ListPolisesUc } from './list-polises.uc';
import { LEADER, POLIS, PolisUcStand, T0, T1 } from './polis-uc.fixture';

let stand: PolisUcStand;
let uc: ListPolisesUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new ListPolisesUc(stand.deps, stand.module);
});

const list = () => uc.handle({}, new GuestCaller(), TEST_TRACE);

describe('ListPolisesUc', () => {
  it('все компании: имя, день, руководитель, голоса', async () => {
    stand.seed();
    stand.seed('gis-expert', testUuid('gis'));

    const polises = expectOk(await list());

    expect(polises.map((polis) => polis.name)).toEqual([
      'u7-dev',
      'gis-expert',
    ]);
    expect(polises[0]).toEqual({
      polisId: POLIS,
      name: 'u7-dev',
      since: T0,
      leader: { personId: LEADER, name: 'Нурболат' },
      withVoice: 1,
      withoutVoice: 0,
    });
  });

  it('порядок — по дню регистрации, а не по месту в хранилище', async () => {
    // Записанная компания уходит в хранилище последней: первая — в конце.
    stand.seed('gis-expert', testUuid('gis'), T1);
    stand.seed();

    const polises = expectOk(await list());

    expect(polises.map((polis) => polis.name)).toEqual([
      'u7-dev',
      'gis-expert',
    ]);
  });

  it('компаний нет — пустой список', async () => {
    expect(expectOk(await list())).toEqual([]);
  });

  it('сервис людей молчит — список без имён, а не отказ', async () => {
    stand.seed();
    stand.silence();
    const [polis] = expectOk(await list());
    expect(polis?.leader).toStrictEqual({ personId: LEADER });
  });

  it('сервис людей сломался — его отказ как есть', async () => {
    stand.users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVER_INTERNAL.err(),
    );
    expectErr(await list(), 'SERVER_INTERNAL');
  });
});
