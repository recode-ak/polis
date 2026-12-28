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
export const leaderOf = (polis: Pick<Polis, 'inside'>, polisId?: string) =>
  ownPolisOf(polis, polisId).leader;

/** Полис, который управляет делом, — из ответа о том, где дело стоит. */
export const managingCompany = (polis: Polis, ownPolisId?: string) =>
  new Company(ownPolisId ? ownPolisOf(polis, ownPolisId) : polis);

/** Свой полис проекта — среди стоящих внутри `polis`: имя, люди и чьё он приложение. */
export function ownPolisOf(
  { inside }: Pick<Polis, 'inside'>,
  polisId?: string,
) {
  const own = inside.find((one) => one.polisId === polisId);
  if (own?.leader) {
    const { name, leader, ownerApp, closed, members = [] } = own;
    return { name, leader, ownerApp, closed, members };
  }
  // ERR-01: недостижимо — свой полис сверен, когда его назвали, места он не
  // меняет, а руководителя не говорят только о вложенной компании без `nested`:
  // чтения её спрашивают с ним, а новое дело берёт полис вида project.
  throw new Error(`open-polis: у проекта нет руководителя, полис ${polisId}`);
}
