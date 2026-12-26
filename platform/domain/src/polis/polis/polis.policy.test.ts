import { describe, expect, it } from 'bun:test';
import { allowed } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import { PolisAr } from './polis.ar';
import { PolisPolicy } from './polis.policy';

const LEADER = testUuid('nurbolat');
const polis = expectOk(
  PolisAr.create(
    { uuid: testUuid('p'), name: 'u7-dev', leaderId: LEADER, basis: 'код' },
    LEADER,
    0,
  ),
);
const { canCorrect, canEnter, canLeave, canOrganize, isPerson } =
  PolisPolicy.rules;

describe('PolisPolicy.canOrganize', () => {
  const [VERA, OLEG] = [testUuid('vera'), testUuid('oleg')];
  const led = expectOk(
    PolisAr.create(
      { uuid: testUuid('o'), name: 'o', leaderId: LEADER, basis: 'код' },
      LEADER,
      0,
    ),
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

describe('PolisPolicy.canEnter', () => {
  const VERA = testUuid('vera');
  const evaluate = (uuid: string) =>
    canEnter.evaluate({ uuid }, { parent: polis });

  it('организатор родителя — можно', () => {
    expect(evaluate(LEADER)).toEqual(allowed);
  });

  it('не организатор, даже член родителя, — отказ говорит, кто может и что делать стоящему выше', () => {
    const vera = { personId: VERA, voice: true, basis: 'дизайн' };
    const joined = PolisAr.restore(polis.snapshot());
    expectOk(joined.accept(vera, LEADER, 1));
    const res = canEnter.evaluate({ uuid: VERA }, { parent: joined });
    expect(res).toMatchObject({
      ...{ allowed: false, rule: 'canEnter' },
      denyMessage:
        'Войти может только организатор полиса уровнем выше. Организуешь полис ещё выше — сначала войди в тот, что между ними.',
    });
  });
});

describe('PolisPolicy.canLeave', () => {
  const VERA = testUuid('vera');
  const joined = expectOk(
    PolisAr.create(
      { uuid: testUuid('q'), name: 'q', leaderId: LEADER, basis: 'код' },
      LEADER,
      0,
    ),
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

describe('PolisPolicy.isPerson', () => {
  it('посторонний — можно; человека нет — отказ', () => {
    const uuid = testUuid('stranger');
    expect(isPerson.evaluate({ uuid }, undefined)).toEqual(allowed);
    expect(isPerson.evaluate(undefined, undefined)).toMatchObject({
      allowed: false,
      rule: 'isPerson',
      denyMessage: 'Это человек делает сам за себя.',
    });
  });
});

describe('PolisPolicy.canCorrect', () => {
  const VERA = testUuid('vera');
  const evaluate = (uuid: string, by: string) =>
    canCorrect.evaluate({ uuid }, { record: { by } });

  it('автор записи — можно: и не организатор, и вышедший', () => {
    expect(evaluate(VERA, VERA)).toEqual(allowed);
  });

  it('не автор — отказ правилом canCorrect, и организатору', () => {
    expect(evaluate(LEADER, VERA)).toMatchObject({
      allowed: false,
      rule: 'canCorrect',
    });
  });
});
