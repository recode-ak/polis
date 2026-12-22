import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPeopleUcDef } from '@polis/domain/users/contract';
import { CoreErrors, GuestCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { GetPolisHistoryUc } from './get-polis-history.uc';
import { LEADER, POLIS, PolisUcStand, T0, T1 } from './polis-uc.fixture';

let stand: PolisUcStand;
let uc: GetPolisHistoryUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new GetPolisHistoryUc(stand.deps, stand.module);
});

const history = (polisId = POLIS) =>
  uc.handle({ polisId }, new GuestCaller(), TEST_TRACE);

describe('GetPolisHistoryUc', () => {
  it('записи по порядку, автор — с именем', async () => {
    const polis = stand.seed();
    expectOk(polis.setVoicePath('Сдать стадию.', LEADER, T1));
    stand.repo.seed(polis.snapshot());

    const by = { personId: LEADER, name: 'Нурболат' };
    expect(expectOk(await history()).records).toEqual([
      { no: 1, kind: 'registered', at: T0, by, text: 'u7-dev' },
      { no: 2, kind: 'voicePath', at: T1, by, text: 'Сдать стадию.' },
    ]);
  });

  it('нет компании — POLIS_NOT_FOUND', async () => {
    const polisId = testUuid('missing');
    const error = expectErr(await history(polisId), 'POLIS_NOT_FOUND');
    expect(error.payload).toEqual({ polisId });
  });

  it('справочник не ответил — его отказ как есть', async () => {
    stand.seed();
    stand.users.answer(GetPeopleUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await history(), 'SERVER_INTERNAL');
  });
});
