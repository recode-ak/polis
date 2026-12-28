import { describe, expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import { Acceptors, Company } from './company';

const [LEADER, MARAT, VERA, GULNARA, ALIEN] = [
  ...(['leader', 'marat', 'vera', 'gulnara', 'alien'] as const),
].map((name) => testUuid(name)) as [string, string, string, string, string];

const member = (personId: string, organizerSince?: number) => ({
  person: { personId },
  since: 1,
  voice: false,
  organizerSince,
});
const company = new Company({
  members: [member(LEADER, 1), member(MARAT, 2), member(VERA)],
} as unknown as ConstructorParameters<typeof Company>[0]);
const acceptors = new Acceptors(company, [
  { person: { personId: GULNARA }, periods: [{}] },
  { person: { personId: ALIEN }, periods: [{ gone: { at: 2 } }] },
]);

describe('Acceptors.deciding: кто вправе принять сейчас', () => {
  it('не решает никто отдельный — все организаторы', () => {
    expect(acceptors.deciding()).toEqual([LEADER, MARAT]);
  });

  it.each([
    ['организатор', MARAT, [MARAT]],
    ['участник', GULNARA, [GULNARA]],
    ['простой член', VERA, []],
    ['ушедший участник', ALIEN, []],
  ])('назван — %s', (_, personId, ids) => {
    expect(acceptors.deciding({ personId, isNamed: true })).toEqual([...ids]);
  });

  it.each([
    ['член', VERA, [VERA]],
    ['участник, но не член', GULNARA, []],
    ['никто здесь', ALIEN, []],
  ])('руководитель внешней — %s', (_, personId, ids) => {
    expect(acceptors.deciding({ personId, isNamed: false })).toEqual([...ids]);
  });
});
