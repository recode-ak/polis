import type { PersonVo } from './person';

/** Что polis берёт из человека сервиса. */
export type KnownPerson = { readonly uuid: string; readonly name: string };

/** Имена известных людей: ими чтения подписывают идентификаторы. */
export class PeopleNames {
  private readonly names: ReadonlyMap<string, string>;

  constructor(people: readonly KnownPerson[]) {
    this.names = new Map(people.map(({ uuid, name }) => [uuid, name]));
  }

  /** Человек для ответа: идентификатор и имя, больше ничего. */
  person(personId: string): PersonVo {
    const name = this.names.get(personId);
    return name === undefined ? { personId } : { personId, name };
  }
}
