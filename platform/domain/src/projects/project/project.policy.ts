import { PolicyDef, type ReadonlyAr, Rule } from 'dmg-core';
import type { Company } from './company';
import type { ProjectAr } from './project.ar';

/** Контекст права руководителя: компания, чьё это дело. */
export type CompanyCtx = { readonly company: Company };

/** Контекст права вести проект: ещё и сам проект. */
export type ProjectCtx = CompanyCtx & {
  readonly project: ReadonlyAr<ProjectAr>;
};

/** Контекст права исправить слова: проект и номер записи. */
export type ProjectRecordCtx = Pick<ProjectCtx, 'project'> & {
  readonly record: number;
};

const canLead = Rule.of({
  name: 'canLead',
  label: 'Руководитель компании',
  denyMessage: 'Это может только руководитель этой компании.',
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
    'Заводит, правит и закрывает проект, ставит ведущего, принимает и возвращает стадии руководитель компании; план и репозитории меняет, начинает и сдаёт стадии он же или ведущий проекта; слова записи исправляет только её автор.',
  rules: {
    canLead,
    canManage: Rule.anyOf(
      {
        name: 'canManage',
        label: 'Руководитель компании или ведущий проекта',
        denyMessage:
          'Это может только руководитель этой компании или ведущий проекта.',
      },
      canLead,
      isManager,
    ),
    /** Членства не требует: свои слова исправит и вышедший из компании. */
    canCorrect: Rule.of({
      name: 'canCorrect',
      label: 'Автор записи',
      denyMessage: 'Исправить можно только свои слова.',
      check: (
        subject: { readonly uuid: string },
        { project, record }: ProjectRecordCtx,
      ) => project.isRecordedBy(record, subject.uuid),
    }),
  },
});
