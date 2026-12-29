import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { TrapAr } from './trap.ar';

const [ANNA, OLEG] = [testUuid('anna'), testUuid('oleg')];
const T0 = Date.UTC(2026, 11, 29, 23);
const WORDS = {
  title: 'ssh: bun не найден',
  symptoms: ['bash: bun: command not found'],
  cause: 'ssh не читает .bashrc',
  fix: 'export PATH',
};
const create = (over: Partial<typeof WORDS> = {}) =>
  expectOk(
    TrapAr.create(
      {
        uuid: '0b6f2c1e-8a4d-4f3b-9c2e-1d5a7b9e3f10',
        by: ANNA,
        ...WORDS,
        ...over,
      },
      T0,
    ),
  );

describe('ловушка', () => {
  it('записана: номер — день и конец id, повтор симптома — один', () => {
    const symptoms = ['раз', 'два', 'раз'];
    expect(create({ symptoms }).whole).toEqual({
      no: 'K-20261229-3f10',
      ...WORDS,
      symptoms: ['раз', 'два'],
      recorded: { by: ANNA, at: T0 },
      edited: undefined,
      outdated: undefined,
      opened: { count: 0 },
    });
  });

  it('правка добавляет симптомы, меняет только названное', () => {
    const trap = create();
    const symptoms = ['zsh: command not found: bun', ...WORDS.symptoms];
    expectOk(trap.edit({ symptoms, fix: 'полный путь' }, OLEG, T0 + 1));
    expect(trap.whole).toMatchObject({
      title: WORDS.title,
      cause: WORDS.cause,
      fix: 'полный путь',
      symptoms: [...WORDS.symptoms, 'zsh: command not found: bun'],
      recorded: { by: ANNA, at: T0 },
      edited: { by: OLEG, at: T0 + 1 },
    });
  });

  it('десять симптомов вместе с прежними можно, одиннадцать — отказ, ничего не тронуто', () => {
    const more = (count: number) =>
      Array.from({ length: count }, (_, at) => `ошибка ${at}`);
    const trap = create();
    const res = trap.edit({ symptoms: more(10), fix: 'x' }, OLEG, T0);
    expectErr(res, 'TRAP_TOO_MANY_SYMPTOMS');
    expect(trap.whole).toEqual(create().whole);
    expectOk(trap.edit({ symptoms: more(9) }, OLEG, T0));
    expect(trap.symptoms).toHaveLength(10);
  });

  it('устарела; вторая пометка — последними словами; поправили — снова действует', () => {
    const trap = create();
    expectOk(trap.outdate('починили', OLEG, T0 + 1));
    expectOk(trap.outdate('починили в 1.5', ANNA, T0 + 2));
    expect(trap.isOutdated).toBe(true);
    expect(trap.whole.outdated).toEqual({
      ...{ why: 'починили в 1.5', by: ANNA, at: T0 + 2 },
    });
    expectOk(trap.edit({ fix: 'иначе' }, OLEG, T0 + 3));
    expect(trap.isOutdated).toBe(false);
  });

  it('открытие считается и автора правки не меняет', () => {
    const trap = create();
    expectOk(trap.open(T0 + 1));
    expectOk(trap.open(T0 + 2));
    expect(trap.whole).toMatchObject({
      opened: { count: 2, at: T0 + 2 },
      edited: undefined,
    });
  });
});
