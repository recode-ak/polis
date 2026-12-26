import type { GetPolisUcDef } from '@polis/domain/polis/contract';
import { Company } from '@polis/domain/projects';
import type { PeopleNames } from '@polis/kernel';
import type { OutputOf } from 'dmg-core';

type Polis = OutputOf<typeof GetPolisUcDef>;

/** Дело, каким его знает оно само: у цели — человек, у проекта — полис. */
type Led = { readonly managerId?: string; readonly ownPolisId?: string };

/** Кто ведёт дела, что стоят в одном полисе, — по ответу «Полиса» о нём. */
export class ProjectManagers {
  private readonly company: Company;

  constructor(
    private readonly polis: Polis,
    private readonly names: PeopleNames,
  ) {
    this.company = new Company(polis);
  }

  /** Цель — названный человек, проект — нынешний руководитель его полиса. */
  of({ managerId, ownPolisId }: Led) {
    if (managerId !== undefined) {
      const managerLeft = !this.company.hasMember(managerId);
      return { manager: this.names.person(managerId), managerLeft };
    }
    return { manager: leaderOf(this.polis, ownPolisId), managerLeft: false };
  }
}

/** Руководитель полиса-проекта, который стоит внутри `polis`. */
export function leaderOf({ inside }: Pick<Polis, 'inside'>, polisId?: string) {
  const leader = inside.find((own) => own.polisId === polisId)?.leader;
  if (leader) return leader;
  // ERR-01: недостижимо — свой полис сверен при заведении, места и вида полис
  // не меняет, а у вложенного проекта руководитель есть всегда.
  throw new Error(`open-polis: у проекта нет руководителя, полис ${polisId}`);
}
