import { beforeEach, describe, expect, it } from 'bun:test';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { CoreErrors, GuestCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { GetPolisHistoryUc } from './get-polis-history.uc';
import {
  LEADER,
  MARAT,
  POLIS,
  PolisUcStand,
  T0,
  T1,
  VERA,
} from './polis-uc.fixture';

let stand: PolisUcStand;
let uc: GetPolisHistoryUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new GetPolisHistoryUc(stand.deps, stand.module);
});

const history = (polisId = POLIS, filter = {}) =>
  uc.handle({ polisId, ...filter }, new GuestCaller(), TEST_TRACE);

describe('GetPolisHistoryUc', () => {
  it('записи по порядку; автор и тот, о ком запись, — с именами', async () => {
    const polis = stand.seedWithVera(true);
    expectOk(polis.setVoicePath('Сдать стадию.', LEADER, T1));
    expectOk(polis.leave(undefined, VERA, T1));
    expectOk(polis.describe('Приложения', LEADER, T1));
    stand.repo.seed(polis.snapshot());

    const by = { personId: LEADER, name: 'Нурболат' };
    const vera = { personId: VERA, name: 'Вера' };
    const path = 'Сдать стадию.';
    expect(expectOk(await history()).records).toEqual([
      { no: 1, kind: 'registered', at: T0, by, person: by, text: 'u7-dev' },
      {
        no: 2,
        kind: 'accepted',
        at: T0,
        by,
        person: vera,
        voice: true,
        text: 'дизайн',
      },
      { no: 3, kind: 'voicePath', at: T1, by, text: path },
      { no: 4, kind: 'left', at: T1, by: vera, person: vera },
      { no: 5, kind: 'described', at: T1, by, text: 'Приложения' },
    ]);
  });

  it('назван человек — записи только о нём; о ком их нет — пусто', async () => {
    stand.seedWithVera(false);
    const numbers = async (personId: string) =>
      expectOk(await history(POLIS, { personId })).records.map((r) => r.no);

    expect(await numbers(VERA)).toEqual([2]);
    expect(await numbers(testUuid('stranger'))).toEqual([]);
  });

  it('исправленное основание — с прежним и днём; у остальных поля нет', async () => {
    const polis = stand.seedWithVera(false);
    expectOk(polis.correctBasis({ record: 2, basis: 'ведёт стадию' }, T1));
    stand.repo.seed(polis.snapshot());

    const [registered, accepted] = expectOk(await history()).records;
    expect(registered).not.toHaveProperty('previous');
    expect(accepted).toMatchObject({
      text: 'ведёт стадию',
      previous: [{ text: 'дизайн', correctedAt: T1 }],
    });
  });

  it('организаторы и смена руководителя: оба названы, запись находится по обоим', async () => {
    const polis = stand.seedOrganized();
    const why = 'Решили на собрании.\nПротокол — example.org/24';
    const change = { personId: MARAT, basis: why };
    expectOk(polis.changeLeader(change, VERA, T1));
    const fixed = 'Решили все.\nПротокол — example.org/25';
    expectOk(polis.correctBasis({ record: 7, basis: fixed }, T1));
    const out = { personId: LEADER, basis: 'отпуск' };
    expectOk(polis.removeOrganizer(out, VERA, T1));
    stand.repo.seed(polis.snapshot());

    const { records } = expectOk(await history());
    expect(records.slice(4).map((r) => [r.kind, r.person?.personId])).toEqual([
      ['organizerAdded', VERA],
      ['organizerAdded', MARAT],
      ['leaderChanged', MARAT],
      ['organizerRemoved', LEADER],
    ]);
    expect(records[6]).toEqual({
      no: 7,
      kind: 'leaderChanged',
      at: T1,
      by: { personId: VERA, name: 'Вера' },
      person: { personId: MARAT },
      previousLeader: { personId: LEADER, name: 'Нурболат' },
      text: fixed,
      previous: [{ text: why, correctedAt: T1 }],
    });
    expect(records[5]?.previousLeader).toBeUndefined();
    for (const personId of [LEADER, MARAT]) {
      const about = expectOk(await history(POLIS, { personId })).records;
      expect(about).toContainEqual(expect.objectContaining({ no: 7 }));
    }
  });

  it('опечатка в отборе — отказ, а не вся история', async () => {
    stand.seed();
    const res = await history(POLIS, { personID: VERA });
    expectErr(res, 'INPUT_VALIDATION');
  });

  it('нет компании — POLIS_NOT_FOUND', async () => {
    const polisId = testUuid('missing');
    const error = expectErr(await history(polisId), 'POLIS_NOT_FOUND');
    expect(error.payload).toEqual({ polisId });
  });

  it('сервис людей молчит — записи без имён, а не отказ', async () => {
    stand.seedWithVera(false);
    stand.silence();
    const [, accepted] = expectOk(await history()).records;
    expect(accepted).toMatchObject({ no: 2, text: 'дизайн' });
    expect(accepted?.by).toStrictEqual({ personId: LEADER });
    expect(accepted?.person).toStrictEqual({ personId: VERA });
  });

  it('сервис людей сломался — его отказ как есть', async () => {
    stand.seed();
    stand.users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVER_INTERNAL.err(),
    );
    expectErr(await history(), 'SERVER_INTERNAL');
  });
});
