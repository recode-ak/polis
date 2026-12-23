import type { PersonVo } from './person';

/** Кого справочник людей знает: идентификатор и имя. */
type KnownPeople = {
  readonly people: readonly { readonly uuid: string; readonly name: string }[];
};

/** Имена из ответа справочника: ими чтения подписывают идентификаторы. */
export class PeopleNames {
  private readonly names: ReadonlyMap<string, string>;

  constructor({ people }: KnownPeople) {
    this.names = new Map(people.map(({ uuid, name }) => [uuid, name]));
  }

  /** Человек для ответа; справочник его не знает — без имени. */
  person(personId: string): PersonVo {
    const name = this.names.get(personId);
    return name === undefined ? { personId } : { personId, name };
  }
}
