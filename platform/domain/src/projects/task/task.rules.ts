import { DomainRuleDef, ok, type ReadonlyAr, RulesDef } from 'dmg-core';
import type { PolisPeople } from '../project/company';
import type { TaskAr } from './task.ar';
import { TaskErrors } from './task.errors';

/** Id, который дало приложение, и что по нему уже есть. */
export type TaskIdCtx = {
  /** Нет — id даст сервер. */
  readonly taskId: string | undefined;
  readonly same: ReadonlyAr<TaskAr> | undefined;
  /** По id уже есть история: он может быть и у полиса, и у проекта. */
  readonly recorded: boolean;
};

const idFree = DomainRuleDef.define({
  name: 'idFree',
  label: 'Id свободен',
  description:
    'С названным id ещё нет ни задачи, ни полиса, ни проекта: история ищет по одному id.',
  error: TaskErrors.ID_TAKEN,
  check: ({ taskId, same, recorded }: TaskIdCtx) =>
    taskId !== undefined && (same || recorded)
      ? TaskErrors.ID_TAKEN.err({ taskId })
      : ok(),
});

/** Кому поручают и кто сейчас в полисе. */
export type AssigneeCtx = {
  readonly assigneeId: string;
  readonly people: PolisPeople;
};

const assigneeIsHere = DomainRuleDef.define({
  name: 'assigneeIsHere',
  label: 'Исполнитель — член или участник полиса',
  description:
    'Поручить можно любому члену полиса, и себе, и нынешнему участнику; постороннему и ушедшему — нет.',
  error: TaskErrors.PERSON_NOT_HERE,
  check: ({ assigneeId, people }: AssigneeCtx) =>
    people.includes(assigneeId)
      ? ok()
      : TaskErrors.PERSON_NOT_HERE.err({ personId: assigneeId }),
});

export const TaskRules = RulesDef.define({
  name: 'task',
  label: 'Правила задач',
  description: 'Кому поручают и какой id можно дать.',
  rules: { idFree, assigneeIsHere },
});
