import { describe, expect, it } from 'bun:test';
import { expectOk } from 'dmg-core/testing';
import { BUN, KEY, SYSTEM, TrapUcStand } from './trap-uc.fixture';

const ERROR = 'bash: bun: command not found';

describe('findTraps', () => {
  it('по тексту ошибки — номер, заголовок и решение; спросить может любой', async () => {
    const stand = new TrapUcStand();
    const no = await stand.recorded();
    const found = [{ no, title: BUN.title, fix: BUN.fix }];
    const text = `+ bun install\n${ERROR}\nexit status 127`;
    expect(expectOk(await stand.find({ text }))).toEqual(found);
    expect(expectOk(await stand.find({ text }, SYSTEM))).toEqual(found);
    expect(expectOk(await stand.find({ text: no }))).toEqual(found);
  });

  it('ничего похожего и пустая база — пустой список', async () => {
    const stand = new TrapUcStand();
    expect(expectOk(await stand.find({ text: ERROR }))).toEqual([]);
    await stand.recorded();
    const text = 'fatal: refusing to merge unrelated histories';
    expect(expectOk(await stand.find({ text }))).toEqual([]);
  });

  it('sure молчит о том, что обычный поиск находит', async () => {
    const stand = new TrapUcStand();
    const no = await stand.recorded();
    const loose = { text: 'не находится bun по ssh' };
    expect(expectOk(await stand.find(loose))).toMatchObject([{ no }]);
    expect(expectOk(await stand.find({ ...loose, sure: true }))).toEqual([]);
    const exact = await stand.find({ text: ERROR, sure: true });
    expect(expectOk(exact)).toMatchObject([{ no }]);
  });

  it('устаревшая не находится, поправленная — снова находится', async () => {
    const stand = new TrapUcStand();
    const no = await stand.recorded();
    expectOk(await stand.outdate(no, 'починили'));
    expect(expectOk(await stand.find({ text: ERROR }))).toEqual([]);
    expectOk(await stand.edit({ no, fix: 'полный путь' }));
    expect(expectOk(await stand.find({ text: ERROR }))).toHaveLength(1);
  });

  it('вывод терминала — с цветом и табуляцией; ключ в запросе не мешает', async () => {
    const stand = new TrapUcStand();
    const no = await stand.recorded();
    const text = `\u001b[31m${ERROR}\u001b[0m\r\n\tтокен ${KEY}\u0007`;
    expect(expectOk(await stand.find({ text }))).toMatchObject([{ no }]);
  });

  it('поиск открытий не считает', async () => {
    const stand = new TrapUcStand();
    const no = await stand.recorded();
    expectOk(await stand.find({ text: ERROR }));
    expect(expectOk(await stand.open(no)).opened).toBe(1);
  });
});
