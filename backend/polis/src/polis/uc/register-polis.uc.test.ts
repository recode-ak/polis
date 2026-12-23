import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPeopleUcDef } from '@polis/domain/users/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { as, LEADER, PolisUcStand, T1 } from './polis-uc.fixture';
import { RegisterPolisUc } from './register-polis.uc';

let stand: PolisUcStand;
let uc: RegisterPolisUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new RegisterPolisUc(stand.deps, stand.module);
});

const register = (name: string, by = LEADER) =>
  uc.handle({ name }, as(by), TEST_TRACE);

describe('RegisterPolisUc', () => {
  it('компания записана: автор — вызывающий, день — часы; событие', async () => {
    const res = await uc.handle(
      { name: ' u7-dev ', description: 'Приложения' },
      as(LEADER),
      TEST_TRACE,
    );

    const { polisId } = expectOk(res);
    const polis = stand.repo.restoredOrThrow(polisId);
    expect(polis.details()).toMatchObject({
      name: 'u7-dev',
      description: { text: 'Приложения', since: T1 },
      leaderId: LEADER,
      since: T1,
    });
    expect(stand.ctx.published.map((e) => e.name)).toEqual([
      'polis.polis.registered',
    ]);
  });

  it('вызывающего нет в справочнике — POLIS_PERSON_UNKNOWN', async () => {
    const stranger = testUuid('stranger');

    const res = await register('u7-dev', stranger);

    expect(expectErr(res, 'POLIS_PERSON_UNKNOWN').payload).toEqual({
      personIds: [stranger],
    });
    stand.expectNothingWritten();
  });

  it('имя у другой компании — POLIS_NAME_TAKEN', async () => {
    stand.seed('u7-dev');
    expectErr(await register('U7-DEV'), 'POLIS_NAME_TAKEN');
    stand.expectNothingWritten();
  });

  it('имя, которое другая компания оставила, — POLIS_NAME_TAKEN', async () => {
    const polis = stand.seed('u7-dev');
    expectOk(polis.rename('u7', LEADER, T1));
    stand.repo.seed(polis.snapshot());
    expectErr(await register('u7-dev'), 'POLIS_NAME_TAKEN');
    stand.expectNothingWritten();
  });

  it('нет в справочнике и имя занято — первым отказ о человеке', async () => {
    stand.seed('u7-dev');
    const res = await register('u7-dev', testUuid('stranger'));
    expectErr(res, 'POLIS_PERSON_UNKNOWN');
  });

  it('служебный знак в описании — INPUT_VALIDATION', async () => {
    const res = await uc.handle(
      { name: 'u7-dev', description: 'Приложения\u001b[1A' },
      as(LEADER),
      TEST_TRACE,
    );
    expectErr(res, 'INPUT_VALIDATION');
    stand.expectNothingWritten();
  });

  it('справочник не ответил — его отказ как есть', async () => {
    stand.users.answer(GetPeopleUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await register('u7-dev'), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
