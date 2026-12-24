import type { OutputOf } from 'dmg-core';
import type { GetPolisUcDef } from '../../polis/contract';

/** Что проекту нужно знать о компании: её руководитель и члены. */
type CompanyPeople = Pick<OutputOf<typeof GetPolisUcDef>, 'leader' | 'members'>;

/**
 * Компания проекта по ответу «Полиса» на этот миг: руководит ли человек и
 * член ли он. Проект состава людей не хранит.
 */
export class Company {
  constructor(private readonly people: CompanyPeople) {}

  isLedBy(personId: string): boolean {
    return this.people.leader.personId === personId;
  }

  hasMember(personId: string): boolean {
    return this.people.members.some(
      ({ person }) => person.personId === personId,
    );
  }
}
