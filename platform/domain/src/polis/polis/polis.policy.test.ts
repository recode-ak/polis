import { describe, expect, it } from 'bun:test';
import { allowed } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { PolisPolicy } from './polis.policy';

const LEADER = testUuid('nurbolat');
const polis = expectOk(
  PolisAr.create({ uuid: testUuid('p'), name: 'u7-dev', leaderId: LEADER }, 0),
);
const { canLead, canLeave } = PolisPolicy.rules;

describe('PolisPolicy.canLead', () => {
  it('руководитель этой компании — можно', () => {
    expect(canLead.evaluate({ uuid: LEADER }, { polis })).toEqual(allowed);
  });

  it('другой человек — отказ правилом canLead', () => {
    expect(
      canLead.evaluate({ uuid: testUuid('vera') }, { polis }),
    ).toMatchObject({ allowed: false, rule: 'canLead' });
  });
});

describe('PolisPolicy.canLeave', () => {
  const VERA = testUuid('vera');
  const joined = expectOk(
    PolisAr.create({ uuid: testUuid('q'), name: 'q', leaderId: LEADER }, 0),
  );
  const vera = { personId: VERA, voice: false, basis: 'дизайн' };
  expectOk(joined.accept(vera, LEADER, 1));

  it('член компании — можно; руководителя останавливает агрегат', () => {
    for (const uuid of [VERA, LEADER]) {
      expect(canLeave.evaluate({ uuid }, { polis: joined })).toEqual(allowed);
    }
  });

  it('не член — отказ правилом canLeave', () => {
    expect(canLeave.evaluate({ uuid: VERA }, { polis })).toMatchObject({
      allowed: false,
      rule: 'canLeave',
    });
  });
});
