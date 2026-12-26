import type { ObjectRecord } from '@polis/kernel';
import { PolicyDef, type ReadonlyAr, Rule } from 'dmg-core';
import type { Company } from './company';
import type { ProjectAr } from './project.ar';

/** Контекст права организатора: полис, который управляет делом. */
export type CompanyCtx = { readonly company: Company };

/** Контекст права вести проект: ещё и сам проект. */
export type ProjectCtx = CompanyCtx & {
  readonly project: ReadonlyAr<ProjectAr>;
};

/** Контекст права передать проект: где он сейчас и куда его передают. */
export type TransferCtx = { readonly from: Company; readonly to: Company };

/** Контекст права исправить слова: чья запись. */
export type ProjectRecordCtx = { readonly record: Pick<ObjectRecord, 'by'> };

const canOrganize = Rule.of({
  name: 'canOrganize',
  label: 'Организатор управляющего полиса',
  denyMessage:
    'Завести дело может организатор полиса, где оно будет стоять, остальное — организатор полиса, который управляет делом. У заведённого проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта.',
  check: (subject: { readonly uuid: string }, { company }: CompanyCtx) =>
    company.isOrganizedBy(subject.uuid),
});

/** Вышел из компании — прав нет, хоть проект и числит его руководителем. */
const isManager = Rule.of({
  name: 'isManager',
  label: 'Руководитель проекта, пока он член компании',
  denyMessage: 'Это может только руководитель проекта.',
  check: (
    subject: { readonly uuid: string },
    { company, project }: ProjectCtx,
  ) => project.isManagedBy(subject.uuid) && company.hasMember(subject.uuid),
});

export const ProjectPolicy = PolicyDef.define({
  name: 'project',
  label: 'Права в проекте',
  description:
    'Делом управляет один полис: проектом — его собственный, целью — тот, где она стоит. Заводит дело организатор полиса, где оно будет стоять; закрывает, ставит цели руководителя, принимает и возвращает стадии организатор управляющего; правит, меняет план, начинает и сдаёт стадии он же или руководитель; передаёт цель другому полису организатор обоих; слова записи исправляет только её автор.',
  rules: {
    canOrganize,
    canManage: Rule.anyOf(
      {
        name: 'canManage',
        label: 'Организатор управляющего полиса или руководитель проекта',
        denyMessage:
          'Это может только организатор полиса, который управляет делом, или руководитель проекта. У проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта.',
      },
      canOrganize,
      isManager,
    ),
    /** Одного полиса мало: проект не забирают и не навязывают. */
    canTransfer: Rule.of({
      name: 'canTransfer',
      label: 'Организатор обоих полисов',
      denyMessage: 'Это может только организатор обоих полисов.',
      check: ({ uuid }: { readonly uuid: string }, { from, to }: TransferCtx) =>
        from.isOrganizedBy(uuid) && to.isOrganizedBy(uuid),
    }),
    /** Членства не требует: свои слова исправит и вышедший из компании. */
    canCorrect: Rule.of({
      name: 'canCorrect',
      label: 'Автор записи',
      denyMessage: 'Исправить можно только свои слова.',
      check: (
        subject: { readonly uuid: string },
        { record }: ProjectRecordCtx,
      ) => record.by === subject.uuid,
    }),
  },
});
