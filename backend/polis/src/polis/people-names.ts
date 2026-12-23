import type { PersonVo } from '@polis/domain/polis';
import type { People } from '@polis/domain/users/contract';

/** Имена из ответа справочника: ими чтения подписывают идентификаторы. */
export class PeopleNames {
  private readonly names: ReadonlyMap<string, string>;

  constructor({ people }: Pick<People, 'people'>) {
    this.names = new Map(people.map(({ uuid, name }) => [uuid, name]));
  }

  /** Человек для ответа; справочник его не знает — без имени. */
  person(personId: string): PersonVo {
    const name = this.names.get(personId);
    return name === undefined ? { personId } : { personId, name };
  }
}
