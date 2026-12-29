import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import { BUN, GUEST, KEY, SYSTEM, TrapUcStand } from './trap-uc.fixture';

describe('recordTrap', () => {
  it('записана: номер — по дню, вырезать нечего', async () => {
    const stand = new TrapUcStand();
    const { no, cut } = expectOk(await stand.record());
    expect(no).toMatch(/^K-20261229-[0-9a-f]{4}$/);
    expect(cut).toEqual([]);
    expect(expectOk(await stand.open(no))).toMatchObject(BUN);
  });

  it('пароли и ключи вырезаны отовсюду, агент видит, что именно', async () => {
    const stand = new TrapUcStand();
    const { no, cut } = expectOk(
      await stand.record({
        title: `вход с ${KEY}`,
        symptoms: [`denied: ${KEY}`],
        cause: `истёк ${KEY}`,
        fix: `новый ${KEY}`,
      }),
    );
    expect(cut.reduce((sum, { count }) => sum + count, 0)).toBe(4);
    expect(JSON.stringify(expectOk(await stand.open(no)))).not.toContain(KEY);
  });

  it('похожая есть — отказ с нею, ничего не записано; another — записана', async () => {
    const stand = new TrapUcStand();
    const no = await stand.recorded();
    const same = { title: 'bun не виден', cause: 'иная', fix: 'иное' };
    const { payload } = expectErr(await stand.record(same), 'TRAP_SIMILAR');
    expect(payload.similar).toEqual([{ no, title: BUN.title, fix: BUN.fix }]);
    expect(await stand.repo.findActing()).toHaveLength(1);

    expectOk(await stand.record({ ...same, another: true }));
    expect(await stand.repo.findActing()).toHaveLength(2);
  });

  it('с устаревшей не сверяется', async () => {
    const stand = new TrapUcStand();
    expectOk(await stand.outdate(await stand.recorded(), 'починили'));
    expectOk(await stand.record());
  });

  it('симптом — одной строкой, без цвета; решение — строками', async () => {
    const stand = new TrapUcStand();
    const no = await stand.recorded({
      symptoms: ['\u001b[31merror:\u001b[0m\n\t нет  файла '],
      fix: ' раз\r\n  два ',
    });
    expect(expectOk(await stand.open(no))).toMatchObject({
      symptoms: ['error: нет файла'],
      fix: 'раз\n  два',
    });
  });

  it('без симптома, с пустым, с одиннадцатью и слишком длинно — отказ', async () => {
    const stand = new TrapUcStand();
    const wrong = [
      { symptoms: [] },
      { symptoms: [' \t'] },
      { symptoms: Array.from({ length: 11 }, (_, at) => `ошибка ${at}`) },
      { title: 'я'.repeat(501) },
      { fix: 'я'.repeat(4001) },
    ];
    for (const over of wrong) {
      expectErr(await stand.record(over), 'INPUT_VALIDATION');
    }
    expectOk(await stand.record({ title: 'я'.repeat(500) }));
  });

  it('пишет агент человека: ни гость, ни приложение само', async () => {
    const stand = new TrapUcStand();
    expectErr(await stand.record({}, GUEST), 'UNAUTHORIZED');
    expectErr(await stand.record({}, SYSTEM), 'UNAUTHORIZED');
  });
});
