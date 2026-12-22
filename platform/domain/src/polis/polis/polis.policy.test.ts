import { describe, expect, it } from 'bun:test';
import { allowed } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { PolisPolicy } from './polis.policy';

const LEADER = testUuid('nurbolat');
const polis = expectOk(
  PolisAr.create({ uuid: testUuid('p'), name: 'u7-dev', leaderId: LEADER }, 0),
);
const { canCorrect, canLead, canLeave } = PolisPolicy.rules;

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

  it('вышедший — уже не член: отказ', () => {
    expectOk(joined.leave(undefined, VERA, 2));
    expect(canLeave.evaluate({ uuid: VERA }, { polis: joined })).toMatchObject({
      allowed: false,
      rule: 'canLeave',
    });
  });
});

describe('PolisPolicy.canCorrect', () => {
  const VERA = testUuid('vera');
  const left = expectOk(
    PolisAr.create({ uuid: testUuid('r'), name: 'r', leaderId: LEADER }, 0),
  );
  const vera = { personId: VERA, voice: false, basis: 'дизайн' };
  expectOk(left.accept(vera, LEADER, 1));
  expectOk(left.leave('переезд', VERA, 2));
  const evaluate = (uuid: string, record: number) =>
    canCorrect.evaluate({ uuid }, { polis: left, record });

  it('автор записи — можно, и вышедшему о своём выходе', () => {
    expect(evaluate(LEADER, 2)).toEqual(allowed);
    expect(evaluate(VERA, 3)).toEqual(allowed);
  });

  it.each([
    ['руководитель — чужую причину выхода', LEADER, 3],
    ['тот, о ком запись, — слова руководителя', VERA, 2],
    ['записи нет', LEADER, 4],
  ])('%s — отказ правилом canCorrect', (_, uuid, record) => {
    expect(evaluate(uuid, record)).toMatchObject({
      allowed: false,
      rule: 'canCorrect',
    });
  });
});
