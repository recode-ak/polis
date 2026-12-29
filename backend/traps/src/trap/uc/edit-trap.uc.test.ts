import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import { BUN, KEY, TrapUcStand } from './trap-uc.fixture';

describe('editTrap', () => {
  it('правит любой: симптом добавлен, решение заменено, ключ вырезан', async () => {
    const stand = new TrapUcStand();
    const no = await stand.recorded();
    const symptoms = ['zsh: command not found: bun'];
    const fix = `полный путь; ${KEY}`;
    const { cut } = expectOk(await stand.edit({ no, symptoms, fix }));
    expect(cut).toMatchObject([{ count: 1 }]);
    const trap = expectOk(await stand.open(no));
    expect(trap).toMatchObject({
      title: BUN.title,
      symptoms: [...BUN.symptoms, ...symptoms],
      cause: BUN.cause,
      edited: { by: { name: 'Олег' } },
    });
    expect(trap.fix).not.toContain(KEY);
  });

  it('менять нечего, номера нет, симптомов стало бы одиннадцать — отказ', async () => {
    const stand = new TrapUcStand();
    const no = await stand.recorded();
    expectErr(await stand.edit({ no }), 'INPUT_VALIDATION');
    const lost = { no: 'K-20261229-0000', fix: 'раз' };
    expectErr(await stand.edit(lost), 'TRAP_NOT_FOUND');
    const symptoms = Array.from({ length: 10 }, (_, at) => `ошибка ${at}`);
    expectErr(await stand.edit({ no, symptoms }), 'TRAP_TOO_MANY_SYMPTOMS');
  });
});
