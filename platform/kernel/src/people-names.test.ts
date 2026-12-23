import { expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import { PeopleNames } from './people-names';

const [VERA, OLEG] = [testUuid('vera'), testUuid('oleg')];

it('PeopleNames.person: справочник знает — с именем, не знает — без него', () => {
  const names = new PeopleNames({ people: [{ uuid: VERA, name: 'Вера' }] });

  expect(names.person(VERA)).toEqual({ personId: VERA, name: 'Вера' });
  expect(names.person(OLEG)).toStrictEqual({ personId: OLEG });
});
