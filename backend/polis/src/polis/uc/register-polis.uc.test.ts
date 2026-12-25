import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, TEST_TRACE } from 'dmg-core/testing';
import { as, LEADER, PolisUcStand, T1 } from './polis-uc.fixture';
import { RegisterPolisUc } from './register-polis.uc';

let stand: PolisUcStand;
let uc: RegisterPolisUc;
beforeEach(() => {
  stand = new PolisUcStand();
  uc = new RegisterPolisUc(stand.deps, stand.module);
});

const register = (name: string) => uc.handle({ name }, as(LEADER), TEST_TRACE);

describe('RegisterPolisUc', () => {
  it('компания записана: автор — вызывающий, день — часы; события', async () => {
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
      'polis.polis.described',
    ]);
  });

  it('людей не спрашивает: вызывающего узнал вход', async () => {
    expectOk(await register('u7-dev'));
    expect(stand.users.received).toEqual([]);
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

  it('служебный знак в описании — INPUT_VALIDATION', async () => {
    const res = await uc.handle(
      { name: 'u7-dev', description: 'Приложения\u001b[1A' },
      as(LEADER),
      TEST_TRACE,
    );
    expectErr(res, 'INPUT_VALIDATION');
    stand.expectNothingWritten();
  });
});
