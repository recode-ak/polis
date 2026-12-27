import { PolicyDef, type ReadonlyAr, Rule } from 'dmg-core';
import type { PolisPeople } from '../project/company';
import type { CompanyCtx } from '../project/project.policy';
import type { TaskAr } from './task.ar';

type Subject = { readonly uuid: string };

/** Контекст прав отменить и переместить: задача и полис, где она стоит. */
export type TaskCtx = CompanyCtx & { readonly task: ReadonlyAr<TaskAr> };

/** Контекст права исполнителя: ещё и кто сейчас в полисе, с участниками. */
export type AssigneeAccessCtx = TaskCtx & { readonly people: PolisPeople };

const isOrganizer = Rule.of({
  name: 'isOrganizer',
  label: 'Организатор полиса',
  denyMessage: 'Это может только организатор полиса.',
  check: ({ uuid }: Subject, { company }: CompanyCtx) =>
    company.isOrganizedBy(uuid),
});

/** Вышел из полиса — прав нет, хоть задача и числит его автором. */
const isAuthor = Rule.of({
  name: 'isAuthor',
  label: 'Автор, пока он член полиса',
  denyMessage: 'Это может только автор задачи.',
  check: ({ uuid }: Subject, { task, company }: TaskCtx) =>
    task.authorId === uuid && company.hasMember(uuid),
});

const canDecline = Rule.of({
  name: 'canDecline',
  label: 'Исполнитель, пока он член или участник полиса',
  denyMessage:
    'Отказаться от задачи может только её исполнитель, пока он член полиса или его участник. Кто исполнитель, скажет getTask; ненужную отменяет автор или организатор — cancelTask.',
  check: ({ uuid }: Subject, { task, people }: AssigneeAccessCtx) =>
    task.isAssignedTo(uuid) && people.includes(uuid),
});

export const TaskPolicy = PolicyDef.define({
  name: 'task',
  label: 'Права на задачу',
  description:
    'Ставит задачу любой член полиса; отказывается от неё исполнитель, пока он член полиса или его участник; отмечает выполненной он же или любой организатор; отменяет и перемещает автор, пока он член, или любой организатор.',
  rules: {
    canCreate: Rule.of({
      name: 'canCreate',
      label: 'Член полиса',
      denyMessage:
        'Поставить задачу может только член полиса: участник и посторонний — нет. Кто член, скажет getPolis.',
      check: ({ uuid }: Subject, { company }: CompanyCtx) =>
        company.hasMember(uuid),
    }),
    canDecline,
    canComplete: Rule.anyOf(
      {
        name: 'canComplete',
        label: 'Исполнитель или организатор полиса',
        denyMessage:
          'Отметить задачу выполненной может только её исполнитель, пока он член полиса или его участник, или организатор полиса. Кто исполнитель, скажет getTask, кто организатор — getPolis.',
      },
      canDecline,
      isOrganizer,
    ),
    canMove: Rule.anyOf(
      {
        name: 'canMove',
        label: 'Автор или организатор полиса',
        denyMessage:
          'Переместить задачу может только тот, кто её поставил, пока он член полиса, или организатор полиса. Кто автор, скажет getTask, кто организатор — getPolis.',
      },
      isAuthor,
      isOrganizer,
    ),
    canCancel: Rule.anyOf(
      {
        name: 'canCancel',
        label: 'Автор или организатор полиса',
        denyMessage:
          'Отменить задачу может только тот, кто её поставил, пока он член полиса, или организатор полиса. Кто автор, скажет getTask; исполнитель вместо отмены отказывается — declineTask.',
      },
      isAuthor,
      isOrganizer,
    ),
  },
});
