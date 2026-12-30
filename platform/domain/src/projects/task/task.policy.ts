import { PolicyDef, type ReadonlyAr, Rule } from 'dmg-core';
import type { PolisPeople } from '../project/company';
import type { CompanyCtx } from '../project/project.policy';
import type { TaskAr } from './task.ar';

type Subject = { readonly uuid: string };

/** Контекст прав автора и организатора: задача и полис, где она стоит. */
export type TaskCtx = CompanyCtx & { readonly task: ReadonlyAr<TaskAr> };

/** Контекст права на слова закрытой: полис не нужен, прав в нём не спрашивают. */
export type TaskWordsCtx = { readonly task: ReadonlyAr<TaskAr> };

/** Контекст прав исполнителя и названных: ещё и кто сейчас в полисе, с участниками. */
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

const isAssignee = Rule.of({
  name: 'isAssignee',
  label: 'Исполнитель, пока он член или участник полиса',
  denyMessage: 'Это может только исполнитель задачи.',
  check: ({ uuid }: Subject, { task, people }: AssigneeAccessCtx) =>
    task.isAssignedTo(uuid) && people.includes(uuid),
});

/**
 * Исполнитель или любой в списке, и отказавшийся, и опоздавший: ему отвечают,
 * что с задачей стало, а не «нет права».
 */
const isNamedHere = (
  { uuid }: Subject,
  { task, people }: AssigneeAccessCtx,
): boolean => task.isNamed(uuid) && people.includes(uuid);

/** Людей в задаче нет: закрыть её может и тот, за кого её ведёт агент. */
const isAuthorOfAgentTask = Rule.of({
  name: 'isAuthorOfAgentTask',
  label: 'Автор задачи без людей, пока он член полиса',
  denyMessage: 'Это может только автор задачи, которую ведёт агент.',
  check: ({ uuid }: Subject, { task, company }: TaskCtx) =>
    task.isOfAgent && task.authorId === uuid && company.hasMember(uuid),
});

export const TaskPolicy = PolicyDef.define({
  name: 'task',
  label: 'Права на задачу',
  description:
    'Ставит задачу любой член полиса; берёт её и отказывается от неё тот, кого она называет — исполнитель или человек из списка, — пока он член полиса или его участник; отмечает выполненной исполнитель или любой организатор, а задачу агента, где людей нет, — и автор; отменяет, перемещает, правит и поручает другим автор, пока он член, или любой организатор; слова о сделанном говорит, исправляет и стирает только тот, кто её закрыл, — и уйдя из полиса.',
  rules: {
    canCreate: Rule.of({
      name: 'canCreate',
      label: 'Член полиса',
      denyMessage:
        'Поставить задачу может только член полиса: участник и посторонний — нет. Кто член, скажет getPolis.',
      check: ({ uuid }: Subject, { company }: CompanyCtx) =>
        company.hasMember(uuid),
    }),
    canTake: Rule.of({
      name: 'canTake',
      label: 'Названный в задаче, пока он член или участник полиса',
      denyMessage:
        'Взять задачу может только тот, кого она называет, пока он член полиса или его участник: ни автор, ни организатор вне списка — нет. Кого называет, скажет getTask; назвать другого может автор или организатор — assignTask.',
      check: isNamedHere,
    }),
    canDecline: Rule.of({
      name: 'canDecline',
      label: 'Названный в задаче, пока он член или участник полиса',
      denyMessage:
        'Отказаться от задачи может только её исполнитель или человек из её списка, пока он член полиса или его участник. Кто это, скажет getTask; ненужную отменяет автор или организатор — cancelTask.',
      check: isNamedHere,
    }),
    canComplete: Rule.anyOf(
      {
        name: 'canComplete',
        label:
          'Исполнитель, организатор полиса или автор задачи, которую ведёт агент',
        denyMessage:
          'Отметить задачу выполненной может только её исполнитель, пока он член полиса или его участник, или организатор полиса; человек из списка сначала берёт её — takeTask; задачу агента, где людей нет, — ещё и её автор, пока он член полиса. Кто исполнитель, скажет getTask, кто организатор — getPolis.',
      },
      isAssignee,
      isAuthorOfAgentTask,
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
    canAssign: Rule.anyOf(
      {
        name: 'canAssign',
        label: 'Автор или организатор полиса',
        denyMessage:
          'Поручить задачу другим может только тот, кто её поставил, пока он член полиса, или организатор полиса. Кто автор, скажет getTask, кто организатор — getPolis; исполнитель вместо этого отказывается — declineTask.',
      },
      isAuthor,
      isOrganizer,
    ),
    canChange: Rule.anyOf(
      {
        name: 'canChange',
        label: 'Автор или организатор полиса',
        denyMessage:
          'Исправить задачу может только тот, кто её поставил, пока он член полиса, или организатор полиса. Кто автор, скажет getTask, кто организатор — getPolis.',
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
    /** Членства не требует: свои слова поправит и сотрёт и вышедший из полиса. */
    canReword: Rule.of({
      name: 'canReword',
      label: 'Закрывший задачу',
      denyMessage:
        'Сказать, исправить и стереть слова о сделанном может только тот, кто закрыл задачу: закрыл организатор — он, а не исполнитель. Кто закрыл, скажет getTask.',
      check: ({ uuid }: Subject, { task }: TaskWordsCtx) =>
        task.isClosedBy(uuid),
    }),
  },
});
