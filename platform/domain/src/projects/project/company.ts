import type { OutputOf } from 'dmg-core';
import type { GetPolisUcDef } from '../../polis/contract';

/** Что проекту нужно знать о компании: её члены, среди них — организаторы, и закрыта ли. */
type CompanyPeople = Pick<OutputOf<typeof GetPolisUcDef>, 'members' | 'closed'>;

/**
 * Компания проекта по ответу «Полиса» на этот миг: организатор ли человек и
 * член ли он. Проект состава людей не хранит.
 */
export class Company {
  constructor(private readonly people: CompanyPeople) {}

  /** Закрыт ли полис вслед за своим проектом. */
  get isClosed(): boolean {
    return this.people.closed !== undefined;
  }

  /** Ведёт ли человек компанию; её руководитель — организатор всегда. */
  isOrganizedBy(personId: string): boolean {
    return this.people.members.some(
      ({ person, organizerSince }) =>
        person.personId === personId && organizerSince !== undefined,
    );
  }

  hasMember(personId: string): boolean {
    return this.people.members.some(
      ({ person }) => person.personId === personId,
    );
  }
}

/** Что нужно знать об участниках полиса: чей период ещё идёт. */
type Participants = readonly {
  readonly person: { readonly personId: string };
  readonly periods: readonly { readonly gone?: unknown }[];
}[];

/** Идёт ли участие человека: у последнего периода нет конца. */
const isParticipant = (participants: Participants, personId: string): boolean =>
  participants.some(({ person, periods }) => {
    const last = periods.at(-1);
    return (
      person.personId === personId &&
      last !== undefined &&
      last.gone === undefined
    );
  });

/** Кто вправе быть принимающим: организатор полиса или его нынешний участник. */
export class Acceptors {
  constructor(
    private readonly company: Company,
    private readonly participants: Participants,
  ) {}

  includes(personId: string): boolean {
    return (
      this.company.isOrganizedBy(personId) ||
      isParticipant(this.participants, personId)
    );
  }
}

/** Кто сейчас в полисе: любой член или нынешний участник. */
export class PolisPeople {
  constructor(
    private readonly company: Company,
    private readonly participants: Participants,
  ) {}

  includes(personId: string): boolean {
    return (
      this.company.hasMember(personId) ||
      isParticipant(this.participants, personId)
    );
  }
}
