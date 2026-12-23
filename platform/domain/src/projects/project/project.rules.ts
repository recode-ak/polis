import { DomainRuleDef, ok, type ReadonlyAr, RulesDef } from 'dmg-core';
import type { ProjectAr } from './project.ar';
import { ProjectErrors } from './project.errors';
import type { CompanyCtx } from './project.policy';
import type { RepoAddress } from './repo-address';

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

/** Кого ставят ведущим и в какой компании. */
export type ManagerCtx = CompanyCtx & { readonly managerId: string };

const managerIsMember = DomainRuleDef.define({
  name: 'managerIsMember',
  label: 'Ведущий — член компании',
  description:
    'Вести проект может любой член компании, с голосом или без; посторонний — нет.',
  error: ProjectErrors.MANAGER_NOT_MEMBER,
  check: ({ managerId, company }: ManagerCtx) =>
    company.hasMember(managerId)
      ? ok()
      : ProjectErrors.MANAGER_NOT_MEMBER.err({ managerId }),
});

/** Репозиторий, который хотят подключить, и остальные проекты всех компаний. */
export type RepoCtx = {
  readonly repo: RepoAddress;
  readonly others: readonly ReadonlyAr<ProjectAr>[];
};

const repoFree = DomainRuleDef.define({
  name: 'repoFree',
  label: 'Репозиторий свободен',
  description:
    'Репозитория нет ни у одного другого открытого проекта, какой бы компании он ни был. Отключённый и репозиторий закрытого проекта свободны.',
  error: ProjectErrors.REPO_TAKEN,
  check: ({ repo, others }: RepoCtx) => {
    const holder = others.find((project) => project.occupies(repo));
    if (!holder) return ok();
    const { uuid: projectId, name } = holder;
    return ProjectErrors.REPO_TAKEN.err({ repo: repo.text, projectId, name });
  },
});

export const ProjectRules = RulesDef.define({
  name: 'project',
  label: 'Правила проектов',
  description:
    'Допустимость действий при нынешних проектах и составе компании.',
  rules: { managerIsMember, nameFree, repoFree },
});
