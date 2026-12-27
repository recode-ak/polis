import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { PolisRules } from './polis.rules';
import { PolisClosing } from './polis-closing';

const VERA = testUuid('vera');
const { idFree, nameFree, parentOpen, personKnown, placeAllowed, sentByOwner } =
  PolisRules.rules;

const polis = (name: string) =>
  expectOk(
    PolisAr.create(
      { uuid: testUuid(name), name, leaderId: VERA, basis: 'так решили' },
      VERA,
      0,
    ),
  );

describe('PolisRules.idFree', () => {
  const all = [polis('gis-expert'), polis('u7-dev')];

  it('id не назван или ни у кого не стоит — можно', () => {
    expectOk(idFree.check({ id: undefined, all, recorded: false }));
    expectOk(
      idFree.check({ id: testUuid('open-school'), all, recorded: false }),
    );
  });

  it('id уже у полиса — POLIS_ID_TAKEN', () => {
    const id = testUuid('u7-dev');
    const res = idFree.check({ id, all, recorded: false });
    expect(expectErr(res, 'POLIS_ID_TAKEN').payload).toEqual({ polisId: id });
  });

  it('полиса с таким id нет, а записи есть — POLIS_ID_TAKEN', () => {
    const id = testUuid('goal');
    const res = idFree.check({ id, all, recorded: true });
    expect(expectErr(res, 'POLIS_ID_TAKEN').payload).toEqual({ polisId: id });
  });
});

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
    ['department', department],
    ['company', company],
    ['company', parentOf('company')],
  ] as const)('%s внутри — можно', (kind, parent) => {
    expectOk(placeAllowed.check({ kind, polis: parent }));
  });

  it.each([
    ['company', project],
    ['company', department],
    ['department', project],
  ] as const)(
    '%s там, где ему не место, — POLIS_PLACE_FORBIDDEN',
    (kind, parent) => {
      const res = placeAllowed.check({ kind, polis: parent });
      expectErr(res, 'POLIS_PLACE_FORBIDDEN');
    },
  );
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

describe('PolisRules.parentOpen', () => {
  it('открыт — можно, закрыт — POLIS_CLOSED', () => {
    const team = polis('Команда');
    expectOk(parentOpen.check({ polis: team }));
    const closing = new PolisClosing(team, polis('u7-dev'));
    expectOk(closing.run('Проект «Заказ» выполнен', VERA, 1));
    expectErr(parentOpen.check({ polis: team }), 'POLIS_CLOSED');
  });
});

describe('PolisRules.sentByOwner', () => {
  const led = polis('school');
  const choice = { ownerApp: 'open-school', basis: 'ведём там' };
  expectOk(led.setOwnerApp(choice, VERA, 1));

  it('хозяин не назван — из любого приложения и из безымянного', () => {
    for (const app of ['shop', undefined]) {
      expectOk(sentByOwner.check({ polis: polis('gis-expert'), app }));
    }
  });

  it('из хозяина и командой polis — можно', () => {
    for (const app of ['open-school', 'cli']) {
      expectOk(sentByOwner.check({ polis: led, app }));
    }
  });

  it('из другого и из безымянного — POLIS_OWNER_APP_OTHER, хозяин назван', () => {
    for (const app of ['shop', undefined]) {
      const res = sentByOwner.check({ polis: led, app });
      expect(expectErr(res, 'POLIS_OWNER_APP_OTHER').payload).toEqual({
        ownerApp: 'open-school',
      });
    }
  });
});
