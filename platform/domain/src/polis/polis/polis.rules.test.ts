import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { PolisRules } from './polis.rules';

const VERA = testUuid('vera');
const { nameFree, personKnown } = PolisRules.rules;

const polis = (name: string) =>
  expectOk(PolisAr.create({ uuid: testUuid(name), name, leaderId: VERA }, 0));

describe('PolisRules.nameFree', () => {
  const others = [polis('gis-expert'), polis('u7-dev')];

  it('имени нет ни у кого — можно', () => {
    expectOk(nameFree.check({ name: 'open-school', others }));
    expectOk(nameFree.check({ name: 'u7-dev', others: [] }));
  });

  it('имя уже стоит у другой, хоть в другом регистре, — POLIS_NAME_TAKEN', () => {
    const res = nameFree.check({ name: 'U7-Dev', others });

    expect(expectErr(res, 'POLIS_NAME_TAKEN').payload).toEqual({
      name: 'U7-Dev',
    });
  });

  it('имя стояло у другой раньше — тоже POLIS_NAME_TAKEN', () => {
    const renamed = polis('u7-dev');
    expectOk(renamed.rename('u7', VERA, 1));
    const res = nameFree.check({ name: 'U7-Dev', others: [renamed] });
    expectErr(res, 'POLIS_NAME_TAKEN');
  });
});

describe('PolisRules.personKnown', () => {
  it('сервис людей знает всех — можно', () => {
    expectOk(personKnown.check({ unknown: [] }));
  });

  it('кого-то не знает — POLIS_PERSON_UNKNOWN', () => {
    const res = personKnown.check({ unknown: [VERA] });

    expect(expectErr(res, 'POLIS_PERSON_UNKNOWN').payload).toEqual({
      personIds: [VERA],
    });
  });
});
