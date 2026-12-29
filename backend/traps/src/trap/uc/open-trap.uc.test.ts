import { describe, expect, it } from 'bun:test';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk } from 'dmg-core/testing';
import { ANNA, BUN, GUEST, OLEG, T0, TrapUcStand } from './trap-uc.fixture';

describe('openTrap', () => {
  it('целиком, с именами; каждое открытие считается', async () => {
    const stand = new TrapUcStand();
    const no = await stand.recorded();
    const opened = {
      ...{ no, ...BUN, opened: 1 },
      recorded: { by: { personId: ANNA, name: 'Анна' }, at: T0 },
    };
    expect(expectOk(await stand.open(no))).toEqual(opened);
    expect(expectOk(await stand.open(no)).opened).toBe(2);
  });

  it('устаревшая открывается и говорит почему', async () => {
    const stand = new TrapUcStand();
    const no = await stand.recorded();
    expectOk(await stand.edit({ no, cause: 'иная' }));
    expectOk(await stand.outdate(no, 'починили в 1.5'));
    const by = { personId: OLEG, name: 'Олег' };
    expect(expectOk(await stand.open(no))).toMatchObject({
      edited: { by, at: T0 },
      outdated: { why: 'починили в 1.5', by, at: T0 },
    });
  });

  it('люди молчат — ловушка без имени', async () => {
    const stand = new TrapUcStand();
    const no = await stand.recorded();
    stand.users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'user' }),
    );
    const { recorded } = expectOk(await stand.open(no));
    expect(recorded.by).toEqual({ personId: ANNA });
  });

  it('номера нет — отказ; гостю — отказ', async () => {
    const stand = new TrapUcStand();
    const no = 'K-20261229-0000';
    const { payload } = expectErr(await stand.open(no), 'TRAP_NOT_FOUND');
    expect(payload).toEqual({ no });
    expectErr(await stand.open(no, GUEST), 'UNAUTHORIZED');
  });
});
