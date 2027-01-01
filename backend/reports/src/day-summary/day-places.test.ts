import { expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import type { Deal } from '../report/report-entries';
import { type Polis, placesOf } from './day-places';

const COMPANY = testUuid('company');
const SITE = testUuid('site');
const leader = { personId: testUuid('leader') };
const about = { since: 1, withVoice: 1, withoutVoice: 0, leader };
const polises: Polis[] = [
  { ...about, polisId: COMPANY, name: 'Мастерская', kind: 'company' },
  {
    ...{ ...about, polisId: SITE, name: 'Сайт', kind: 'project' },
    parentId: COMPANY,
  },
];
const dealOf = (due: string, since: number, closed?: true): Deal => ({
  ...{ projectId: testUuid(due), name: 'Сайт', polisId: SITE, due },
  ...{ ownPolisId: SITE, since: { at: since }, ...(closed && { closed }) },
});
const dueOf = (...deals: readonly Deal[]) =>
  placesOf(polises, deals).find(({ polisId }) => polisId === SITE)?.standing
    ?.due;

it('у полиса два дела — срок не закрытого, в каком бы порядке ни пришли', () => {
  const [past, now] = [dealOf('2027-01-01', 1, true), dealOf('2027-02-01', 2)];
  expect(dueOf(past, now)).toBe('2027-02-01');
  expect(dueOf(now, past)).toBe('2027-02-01');
});

it('закрыты оба — последнее по заведению', () => {
  const [first, last] = [
    dealOf('2027-01-01', 1, true),
    dealOf('2027-02-01', 2, true),
  ];
  expect(dueOf(first, last)).toBe('2027-02-01');
  expect(dueOf(last, first)).toBe('2027-02-01');
});
