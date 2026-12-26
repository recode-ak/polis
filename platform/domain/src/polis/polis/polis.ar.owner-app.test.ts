import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { said } from './polis.ar.fixture';
import { PolisBranch } from './polis-branch';

// Хозяин полиса — приложение, которое его ведёт: пометка, а не право.

const ID = testUuid('school');
const LEADER = testUuid('nurbolat');
const GIS = testUuid('gis');
const T0 = Date.UTC(2026, 11, 26);
const T1 = Date.UTC(2027, 0, 10);

const create = (ownerApp?: string, uuid = ID, parentId?: string) =>
  expectOk(
    PolisAr.create(
      {
        ...{ uuid, name: 'Школа', leaderId: LEADER, basis: 'учим людей' },
        ownerApp,
        place: parentId
          ? { kind: 'project', parent: { polisId: parentId, name: 'gis' } }
          : undefined,
      },
      LEADER,
      T0,
    ),
  );

/** Одна запись о хозяине. */
const set = (ownerApp: string, was: string | null, basis: string) => ({
  ...{ no: 2, kind: 'ownerAppSet', at: T1, by: LEADER },
  ...{ ownerApp, basis, was: { ownerApp: was } },
});

describe('хозяин при заведении', () => {
  it('назван — в состоянии, в ответах и в записи 1', () => {
    const polis = create('open-school');

    expect(polis.snapshot().ownerApp).toBe('open-school');
    expect(polis.details().ownerApp).toBe('open-school');
    expect(polis.summary().ownerApp).toBe('open-school');
    expect(said(polis)).toEqual([
      expect.objectContaining({ kind: 'registered', ownerApp: 'open-school' }),
    ]);
  });

  it('не назван — ни в состоянии, ни в записи поля нет', () => {
    const polis = create();

    expect(polis.snapshot()).not.toHaveProperty('ownerApp');
    expect(polis.details().ownerApp).toBeUndefined();
    expect(polis.summary().ownerApp).toBeUndefined();
    expect(said(polis)[0]).not.toHaveProperty('ownerApp');
  });

  it('у родителя назван, у вложенного нет — по наследству не идёт', () => {
    const [school, lab] = [testUuid('a'), testUuid('b')];
    const branch = new PolisBranch([
      create('u7-dev', GIS),
      create('open-school', school, GIS),
      create(undefined, lab, GIS),
    ]);

    expect(
      branch.inside(GIS, false).map((polis) => [polis.polisId, polis.ownerApp]),
    ).toEqual([
      [school, 'open-school'],
      [lab, undefined],
    ]);
  });
});

describe('PolisAr.setOwnerApp', () => {
  it('назвать впервые — запись, где раньше не был назван; остальное прежнее', () => {
    const polis = create();
    const before = polis.snapshot();
    polis.pullEvents();

    expectOk(
      polis.setOwnerApp(
        { ownerApp: 'open-school', basis: 'ведём в ней' },
        LEADER,
        T1,
      ),
    );

    expect(said(polis)).toEqual([set('open-school', null, 'ведём в ней')]);
    const { version, updatedAt } = polis.snapshot();
    expect(polis.snapshot()).toEqual({
      ...{ ...before, version, updatedAt },
      ...{ ownerApp: 'open-school', lastRecord: 2 },
    });
  });

  it('сменить — прежний хозяин в записи', () => {
    const polis = create('u7-dev');
    polis.pullEvents();

    expectOk(
      polis.setOwnerApp(
        { ownerApp: 'open-school', basis: 'переехали' },
        LEADER,
        T1,
      ),
    );

    expect(polis.details().ownerApp).toBe('open-school');
    expect(said(polis)).toEqual([set('open-school', 'u7-dev', 'переехали')]);
  });

  it('хозяин уже этот — отказ, ничего не записано', () => {
    const polis = create('open-school');
    const before = polis.snapshot();
    polis.pullEvents();

    expectErr(
      polis.setOwnerApp(
        { ownerApp: 'open-school', basis: 'ещё раз' },
        LEADER,
        T1,
      ),
      'POLIS_OWNER_APP_SAME',
    );

    expect(polis.snapshot()).toEqual(before);
    expect(said(polis)).toEqual([]);
  });

  it('приложение, которого в списке больше нет, читается и меняется', () => {
    const polis = PolisAr.restore(create('old-app').snapshot());
    expect(polis.details().ownerApp).toBe('old-app');

    expectOk(
      polis.setOwnerApp(
        { ownerApp: 'open-school', basis: 'переехали' },
        LEADER,
        T1,
      ),
    );

    expect(said(polis)).toEqual([set('open-school', 'old-app', 'переехали')]);
  });
});
