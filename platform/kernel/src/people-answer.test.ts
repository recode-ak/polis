import { describe, expect, it } from 'bun:test';
import { CoreErrors, ok, type Result } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PeopleAnswer } from './people-answer';

const [VERA, OLEG, RENAT] = [
  testUuid('vera'),
  testUuid('oleg'),
  testUuid('renat'),
];

type Person = {
  readonly uuid: string;
  readonly name: string;
  readonly nameSource?: 'default' | 'given';
  readonly telegramId: number;
  readonly nick: string;
};

/** Человек, как его отдаёт сервис: целиком. */
const vera: Person = {
  uuid: VERA,
  name: 'Вера',
  telegramId: 1001,
  nick: 'vera',
};

type Answer = Result<
  { readonly users: Person[]; readonly unavailable: string[] },
  | ReturnType<typeof CoreErrors.SERVICE_UNAVAILABLE.make>
  | ReturnType<typeof CoreErrors.SERVER_INTERNAL.make>
>;

const answer = (users: Person[], unavailable: string[] = []): Answer =>
  ok({ users, unavailable });
const silent = (): Answer =>
  CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'user' });
const broken = (): Answer => CoreErrors.SERVER_INTERNAL.err();

describe('PeopleAnswer.names', () => {
  it('известный — только идентификатор и имя; неизвестный и тот, о ком не ответили, — без имени', () => {
    const { names } = expectOk(PeopleAnswer.names(answer([vera], [OLEG])));

    expect(names.person(VERA)).toStrictEqual({ personId: VERA, name: 'Вера' });
    expect(names.person(OLEG)).toStrictEqual({ personId: OLEG });
    expect(names.person(RENAT)).toStrictEqual({ personId: RENAT });
  });

  it('не назвался — без имени, а не заглушкой; назвался сам — с именем', () => {
    const unnamed: Person = {
      ...vera,
      name: 'Без имени',
      nameSource: 'default',
    };
    const oleg: Person = {
      ...vera,
      uuid: OLEG,
      name: 'Олег',
      nameSource: 'given',
    };
    const { names } = expectOk(PeopleAnswer.names(answer([unnamed, oleg])));

    expect(names.person(VERA)).toStrictEqual({ personId: VERA });
    expect(names.person(OLEG)).toStrictEqual({ personId: OLEG, name: 'Олег' });
  });

  it('сервис молчит — не отказ: все без имени', () => {
    const { names } = expectOk(PeopleAnswer.names(silent()));

    expect(names.person(VERA)).toStrictEqual({ personId: VERA });
  });

  it('прочий отказ — как есть', () => {
    expectErr(PeopleAnswer.names(broken()), 'SERVER_INTERNAL');
  });
});

describe('PeopleAnswer.unknown', () => {
  it('назван тот, кого нет в ответе; известны все — пусто', () => {
    const some = PeopleAnswer.unknown([VERA, OLEG], answer([vera]));
    const all = PeopleAnswer.unknown([VERA], answer([vera]));

    expect(expectOk(some)).toEqual({ unknown: [OLEG] });
    expect(expectOk(all)).toEqual({ unknown: [] });
  });

  it('о ком-то не ответили — «недоступен», хоть другой и правда неизвестен', () => {
    const res = PeopleAnswer.unknown(
      [VERA, OLEG, RENAT],
      answer([vera], [OLEG]),
    );

    expect(expectErr(res, 'SERVICE_UNAVAILABLE').payload).toEqual({
      service: 'user',
    });
  });

  it('отказ сервиса — как есть', () => {
    expectErr(PeopleAnswer.unknown([VERA], silent()), 'SERVICE_UNAVAILABLE');
    expectErr(PeopleAnswer.unknown([VERA], broken()), 'SERVER_INTERNAL');
  });
});
