import { describe, expect, it } from 'bun:test';
import { allowed } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { PolisPolicy } from './polis.policy';

const LEADER = testUuid('nurbolat');
const polis = expectOk(
  PolisAr.create({ uuid: testUuid('p'), name: 'u7-dev', leaderId: LEADER }, 0),
);
const { canCorrect, canLeave, canOrganize } = PolisPolicy.rules;

describe('PolisPolicy.canOrganize', () => {
  const [VERA, OLEG] = [testUuid('vera'), testUuid('oleg')];
  const led = expectOk(
    PolisAr.create({ uuid: testUuid('o'), name: 'o', leaderId: LEADER }, 0),
  );
  for (const personId of [VERA, OLEG]) {
    const member = { personId, voice: true, basis: 'дизайн' };
    expectOk(led.accept(member, LEADER, 1));
  }
  expectOk(led.addOrganizer({ personId: VERA, basis: 'дела' }, LEADER, 2));
  const evaluate = (uuid: string, of = led) =>
    canOrganize.evaluate({ uuid }, { polis: of });

  it('руководитель и организатор — можно', () => {
    expect(evaluate(LEADER)).toEqual(allowed);
    expect(evaluate(VERA)).toEqual(allowed);
  });

  it.each([
    ['член с голосом', OLEG, led],
    ['посторонний', testUuid('stranger'), led],
    ['организатор другой компании', VERA, polis],
  ])('%s — отказ говорит, кто может', (_, uuid, of) => {
    expect(evaluate(uuid, of)).toMatchObject({
      allowed: false,
      rule: 'canOrganize',
      denyMessage: 'Это может только организатор этой компании.',
    });
  });

  it('вышел — права нет сразу', () => {
    const left = PolisAr.restore(led.snapshot());
    expectOk(left.leave(undefined, VERA, 3));
    expect(evaluate(VERA, left)).toMatchObject({ allowed: false });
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
    ['организатор — чужую причину выхода', LEADER, 3],
    ['тот, о ком запись, — слова организатора', VERA, 2],
    ['записи нет', LEADER, 4],
  ])('%s — отказ правилом canCorrect', (_, uuid, record) => {
    expect(evaluate(uuid, record)).toMatchObject({
      allowed: false,
      rule: 'canCorrect',
    });
  });
});
