import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { PolisRules } from './polis.rules';

const VERA = testUuid('vera');
const { nameFree, personKnown, placeAllowed } = PolisRules.rules;

const polis = (name: string) =>
  expectOk(
    PolisAr.create(
      { uuid: testUuid(name), name, leaderId: VERA, basis: 'так решили' },
      VERA,
      0,
    ),
  );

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

describe('PolisRules.placeAllowed', () => {
  const parentOf = (kind: 'project' | 'department' | 'company') => {
    const parent = { polisId: testUuid('root'), name: 'gis-expert' };
    const input = {
      ...{ uuid: testUuid(kind), name: kind, leaderId: VERA },
      ...{ basis: 'так решили', place: { kind, parent } },
    };
    return expectOk(PolisAr.create(input, VERA, 0));
  };
  const company = polis('u7-dev');
  const [project, department] = [parentOf('project'), parentOf('department')];

  it.each([
    ['project', company],
    ['project', project],
    ['project', department],
    ['department', company],
    ['department', project],
    ['department', department],
    ['company', company],
    ['company', parentOf('company')],
  ] as const)('%s внутри — можно', (kind, parent) => {
    expectOk(placeAllowed.check({ kind, polis: parent }));
  });

  it.each([
    ['проекта', project],
    ['отдела', department],
  ])('компания внутри %s — POLIS_PLACE_FORBIDDEN', (_, parent) => {
    const res = placeAllowed.check({ kind: 'company', polis: parent });
    expectErr(res, 'POLIS_PLACE_FORBIDDEN');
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
