import type { ObjectRecord } from '@polis/kernel';
import { PolicyDef, type ReadonlyAr, Rule } from 'dmg-core';
import type { Acceptors, Company } from './company';
import type { ProjectAr } from './project.ar';

/** Контекст права организатора: полис, который управляет делом. */
export type CompanyCtx = { readonly company: Company };

/** Контекст права вести проект: ещё и сам проект. */
export type ProjectCtx = CompanyCtx & {
  readonly project: ReadonlyAr<ProjectAr>;
};

/** Контекст права принимать: ещё и кто им может быть. */
export type AcceptanceCtx = ProjectCtx & { readonly acceptors: Acceptors };

/** Контекст права передать проект: где он сейчас и куда его передают. */
export type TransferCtx = { readonly from: Company; readonly to: Company };

/** Контекст права сменить вид: сам полис и тот, в котором он стоит. */
export type ChangeKindCtx = {
  readonly polis: Company;
  readonly parent: Company;
};

/** Контекст права исправить слова: чья запись. */
export type ProjectRecordCtx = { readonly record: Pick<ObjectRecord, 'by'> };

const canOrganize = Rule.of({
  name: 'canOrganize',
  label: 'Организатор управляющего полиса',
  denyMessage:
    'Завести дело может организатор полиса, где оно будет стоять, остальное — организатор полиса, который управляет делом. У заведённого проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта; организатор полиса уровнем выше входит в него сам, enterPolis.',
  check: (subject: { readonly uuid: string }, { company }: CompanyCtx) =>
    company.isOrganizedBy(subject.uuid),
});

/** Вышел из полиса — прав нет, хоть проект и числит его руководителем. */
const isManager = Rule.of({
  name: 'isManager',
  label: 'Руководитель проекта, пока он член полиса',
  denyMessage: 'Это может только руководитель проекта.',
  check: (
    subject: { readonly uuid: string },
    { company, project }: ProjectCtx,
  ) => project.isManagedBy(subject.uuid) && company.hasMember(subject.uuid),
});

/** Принимающего не назвали — решает организатор, как всегда. */
const organizerAccepts = Rule.of({
  ...canOrganize.texts(),
  label: 'Организатор управляющего полиса, пока принимающий не назван',
  check: (subject: { readonly uuid: string }, ctx: ProjectCtx) =>
    ctx.project.acceptorId !== undefined ||
    ctx.company.isOrganizedBy(subject.uuid),
});

/** Названный ушёл из полиса: никто за него не решает, пока не назовут другого. */
const acceptorHere = Rule.of({
  name: 'acceptorHere',
  label: 'Названный принимающий — организатор или участник полиса',
  denyMessage:
    'Принимать некому: названный принимающий больше не организатор и не участник полиса, который управляет делом. Организатор этого полиса может назвать другого или снять его, с причиной; кто назван, сказано в деле — поле acceptor.',
  check: (
    _: { readonly uuid: string },
    { project, acceptors }: AcceptanceCtx,
  ) =>
    project.acceptorId === undefined || acceptors.includes(project.acceptorId),
});

const isAcceptor = Rule.of({
  name: 'isAcceptor',
  label: 'Названный принимающий, если он назван',
  denyMessage:
    'Принимает, возвращает и закрывает выполненным только названный принимающий. Кто это, сказано в деле — поле acceptor. Сменить или снять его может организатор полиса, который управляет делом, с причиной.',
  check: (subject: { readonly uuid: string }, { project }: ProjectCtx) =>
    project.acceptorId === undefined || project.acceptorId === subject.uuid,
});

export const ProjectPolicy = PolicyDef.define({
  name: 'project',
  label: 'Права в проекте',
  description:
    'Делом управляет один полис: проектом — его собственный, целью — тот, где она стоит. Заводит дело организатор полиса, где оно будет стоять; останавливает, отменяет, ставит цели руководителя и называет принимающего организатор управляющего; он же даёт цели свой полис; принимает, возвращает стадии и закрывает выполненным названный принимающий, а не назван — тот же организатор; правит, меняет план, начинает и сдаёт стадии он же или руководитель; передаёт цель другому полису организатор обоих; вид полиса меняет организатор его и родителя; слова записи исправляет только её автор. Цель заводит, закрывает выполненной и останавливает и само приложение, которое ведёт полис: человека за вызовом нет.',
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
    canAccept: Rule.allOf(organizerAccepts, acceptorHere, isAcceptor),
    /** Одного полиса мало: проект не забирают и не навязывают. */
    canTransfer: Rule.of({
      name: 'canTransfer',
      label: 'Организатор обоих полисов',
      denyMessage:
        'Передать цель может только организатор обоих полисов: того, где она стоит, и того, куда её передают. Кто организатор, скажет getPolis: пусть передаст тот, кто ведёт оба, или стань организатором второго. Проект со своим полисом не передают никому.',
      check: ({ uuid }: { readonly uuid: string }, { from, to }: TransferCtx) =>
        from.isOrganizedBy(uuid) && to.isOrganizedBy(uuid),
    }),
    /** Подразделением родителя полис не становится помимо родителя, и наоборот. */
    canChangeKind: Rule.of({
      name: 'canChangeKind',
      label: 'Организатор полиса и его родителя',
      denyMessage:
        'Сменить вид полиса может только организатор обоих: его самого и полиса, в котором он прямо стоит. Кто организатор, скажет getPolis. Организатор родителя входит во внутренний сам, enterPolis; организатора внутреннего в родителе берёт организатор родителя.',
      check: (
        { uuid }: { readonly uuid: string },
        { polis, parent }: ChangeKindCtx,
      ) => polis.isOrganizedBy(uuid) && parent.isOrganizedBy(uuid),
    }),
    /** Членства не требует: свои слова исправит и вышедший из полиса. */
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
