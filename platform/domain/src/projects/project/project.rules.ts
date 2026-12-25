import { DomainRuleDef, ok, type ReadonlyAr, RulesDef } from 'dmg-core';
import type { ProjectAr } from './project.ar';
import { ProjectErrors } from './project.errors';
import type { CompanyCtx } from './project.policy';

/** Имя, которое хотят взять, и остальные проекты той же компании. */
export type ProjectNameCtx = {
  /** Нет — имя не меняют. */
  readonly name?: string;
  readonly others: readonly ReadonlyAr<ProjectAr>[];
};

const nameFree = DomainRuleDef.define({
  name: 'nameFree',
  label: 'Имя свободно в компании',
  description:
    'Имени нет и не было ни у одного другого проекта этой компании, и у закрытого; регистр и лишние пробелы не в счёт. У проектов других компаний имя может быть таким же.',
  error: ProjectErrors.NAME_TAKEN,
  check: ({ name, others }: ProjectNameCtx) =>
    name !== undefined && others.some((project) => project.hasHeldName(name))
      ? ProjectErrors.NAME_TAKEN.err({ name })
      : ok(),
});

/** Кого ставят руководителем проекта и в какой компании. */
export type ManagerCtx = CompanyCtx & { readonly managerId: string };

const managerIsMember = DomainRuleDef.define({
  name: 'managerIsMember',
  label: 'Руководитель проекта — член компании',
  description:
    'Вести проект может любой член компании, с голосом или без; посторонний — нет.',
  error: ProjectErrors.MANAGER_NOT_MEMBER,
  check: ({ managerId, company }: ManagerCtx) =>
    company.hasMember(managerId)
      ? ok()
      : ProjectErrors.MANAGER_NOT_MEMBER.err({ managerId }),
});

export const ProjectRules = RulesDef.define({
  name: 'project',
  label: 'Правила проектов',
  description:
    'Допустимость действий при нынешних проектах и составе компании.',
  rules: { managerIsMember, nameFree },
});
