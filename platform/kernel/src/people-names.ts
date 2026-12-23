import type { PersonVo } from './person';

/** Что polis берёт из человека сервиса. */
export type KnownPerson = {
  readonly uuid: string;
  readonly name: string;
  /** `default` — человек не назвался: `name` — заглушка, а не имя. */
  readonly nameSource?: 'default' | 'given' | undefined;
};

/** Имена тех, кто назвался: ими чтения подписывают идентификаторы. */
export class PeopleNames {
  private readonly names: ReadonlyMap<string, string>;

  constructor(people: readonly KnownPerson[]) {
    const named = people.filter(({ nameSource }) => nameSource !== 'default');
    this.names = new Map(named.map(({ uuid, name }) => [uuid, name]));
  }

  /** Человек для ответа: идентификатор и имя, больше ничего. */
  person(personId: string): PersonVo {
    const name = this.names.get(personId);
    return name === undefined ? { personId } : { personId, name };
  }
}
