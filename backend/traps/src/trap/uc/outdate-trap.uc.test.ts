import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import { KEY, TrapUcStand } from './trap-uc.fixture';

describe('outdateTrap', () => {
  it('помечает любой; ключ из причины вырезан', async () => {
    const stand = new TrapUcStand();
    const no = await stand.recorded();
    const { cut } = expectOk(await stand.outdate(no, `сменили ${KEY}`));
    expect(cut).toMatchObject([{ count: 1 }]);
    const { outdated } = expectOk(await stand.open(no));
    expect(outdated?.why).toStartWith('сменили');
    expect(outdated?.why).not.toContain(KEY);
  });

  it('номера нет или не сказано почему — отказ', async () => {
    const stand = new TrapUcStand();
    const no = await stand.recorded();
    expectErr(await stand.outdate('K-20261229-0000', 'х'), 'TRAP_NOT_FOUND');
    expectErr(await stand.outdate(no, ' '), 'INPUT_VALIDATION');
  });
});
