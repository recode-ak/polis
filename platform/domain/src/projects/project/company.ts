import type { OutputOf } from 'dmg-core';
import type { GetPolisUcDef } from '../../polis/contract';

/** Что проекту нужно знать о компании: её члены, среди них — организаторы. */
type CompanyPeople = Pick<OutputOf<typeof GetPolisUcDef>, 'members'>;

/**
 * Компания проекта по ответу «Полиса» на этот миг: организатор ли человек и
 * член ли он. Проект состава людей не хранит.
 */
export class Company {
  constructor(private readonly people: CompanyPeople) {}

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
