import { beforeEach, describe, expect, it } from 'bun:test';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { CoreErrors, GuestCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { ListPolisesUc } from './list-polises.uc';
import { LEADER, POLIS, PolisUcStand, T0, T1, VERA } from './polis-uc.fixture';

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
      kind: 'company',
      since: T0,
      leader: { personId: LEADER, name: 'Нурболат' },
      withVoice: 1,
      withoutVoice: 0,
    });
  });

  it('вложенный — с видом и родителем; счёт членов — только свои', async () => {
    stand.seed();
    const vera = { personId: VERA, voice: true, basis: 'дизайн' };
    const school = stand.seedInside('школа', 'project');
    expectOk(school.accept(vera, LEADER, T1));
    stand.repo.seed(school.snapshot());

    expect(expectOk(await list())).toMatchObject([
      { name: 'u7-dev', kind: 'company', withVoice: 1 },
      { name: 'школа', kind: 'project', parentId: POLIS, withVoice: 2 },
    ]);
  });

  it('хозяин — у кого назван', async () => {
    const parent = stand.seed();
    stand.seedInside('школа', 'project');
    const choice = { ownerApp: 'u7-dev', basis: 'ведём там' };
    expectOk(parent.setOwnerApp(choice, LEADER, T1));
    stand.repo.seed(parent.snapshot());

    const polises = expectOk(await list());

    expect(polises.map(({ name, ownerApp }) => [name, ownerApp])).toEqual([
      ['u7-dev', 'u7-dev'],
      ['школа', undefined],
    ]);
  });

  it('переименовали — с прежними именами', async () => {
    const polis = stand.seed();
    expectOk(polis.rename('u8', LEADER, T1));
    stand.repo.seed(polis.snapshot());

    const [renamed] = expectOk(await list());

    expect(renamed).toMatchObject({ name: 'u8', formerNames: ['u7-dev'] });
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
