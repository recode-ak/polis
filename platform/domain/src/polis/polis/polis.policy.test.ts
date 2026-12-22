import { describe, expect, it } from 'bun:test';
import { allowed } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { PolisPolicy } from './polis.policy';

const LEADER = testUuid('nurbolat');
const polis = expectOk(
  PolisAr.create({ uuid: testUuid('p'), name: 'u7-dev', leaderId: LEADER }, 0),
);
const { canLead } = PolisPolicy.rules;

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
