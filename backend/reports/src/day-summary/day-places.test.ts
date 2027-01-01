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
const dealOf = (result: string, since: number, closed?: true): Deal => ({
  ...{ projectId: testUuid(result), name: 'Сайт', polisId: SITE, result },
  ...{ ownPolisId: SITE, since: { at: since }, ...(closed && { closed }) },
});
const resultOf = (...deals: readonly Deal[]) =>
  placesOf(polises, deals).find(({ polisId }) => polisId === SITE)?.result;

it('у полиса два дела — обещает не закрытое, в каком бы порядке ни пришли', () => {
  const [past, now] = [dealOf('Прежнее', 1, true), dealOf('Нынешнее', 2)];
  expect(resultOf(past, now)).toBe('Нынешнее');
  expect(resultOf(now, past)).toBe('Нынешнее');
});

it('закрыты оба — последнее по заведению', () => {
  const [first, last] = [dealOf('Первое', 1, true), dealOf('Второе', 2, true)];
  expect(resultOf(first, last)).toBe('Второе');
  expect(resultOf(last, first)).toBe('Второе');
});
