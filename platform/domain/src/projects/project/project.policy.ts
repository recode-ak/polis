import { PolicyDef, type ReadonlyAr, Rule } from 'dmg-core';
import type { Company } from './company';
import type { ProjectAr } from './project.ar';

/** Контекст права руководителя: компания, чьё это дело. */
export type CompanyCtx = { readonly company: Company };

/** Контекст права вести проект: ещё и сам проект. */
export type ProjectCtx = CompanyCtx & {
  readonly project: ReadonlyAr<ProjectAr>;
};

const canLead = Rule.of({
  name: 'canLead',
  label: 'Руководитель компании',
  denyMessage: 'Это может только руководитель.',
  check: (subject: { readonly uuid: string }, { company }: CompanyCtx) =>
    company.isLedBy(subject.uuid),
});

/** Вышел из компании — прав нет, хоть проект и числит его ведущим. */
const isManager = Rule.of({
  name: 'isManager',
  label: 'Ведущий проекта, пока он член компании',
  denyMessage: 'Это может только ведущий проекта.',
  check: (
    subject: { readonly uuid: string },
    { company, project }: ProjectCtx,
  ) => project.isManagedBy(subject.uuid) && company.hasMember(subject.uuid),
});

export const ProjectPolicy = PolicyDef.define({
  name: 'project',
  label: 'Права в проекте',
  description:
    'Заводит проект и принимает стадии руководитель компании; план меняет, начинает и сдаёт стадии он же или ведущий проекта.',
  rules: {
    canLead,
    canManage: Rule.anyOf(
      {
        name: 'canManage',
        label: 'Руководитель компании или ведущий проекта',
        denyMessage: 'Это может только руководитель или ведущий проекта.',
      },
      canLead,
      isManager,
    ),
  },
});
