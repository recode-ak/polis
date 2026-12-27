import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';
import { TaskStateText } from './task.state';

export const TaskErrors = ErrorDef.define('TASK', {
  NOT_FOUND: {
    kind: 'not_found',
    label: 'Задачи нет',
    description: 'Задачи с таким идентификатором нет.',
    payload: v.object({ taskId: F.uuid('задачи') }),
  },
  ID_TAKEN: {
    kind: 'conflict',
    label: 'Id занят',
    description:
      'По этому id уже есть задача — своя постановка прошла раньше — или по нему живёт полис или проект: тогда нужен другой id. Чей он, скажет getHistory: в ответе — object. Новой задачи и записи не появилось.',
    payload: v.object({ taskId: F.uuid('задачи') }),
  },
  PERSON_NOT_HERE: {
    kind: 'conflict',
    label: 'Человека нет в полисе',
    description:
      'Исполнитель — член полиса или его нынешний участник, а названный — ни то ни другое или уже ушёл. Кто в полисе, скажут getPolis и getParticipants. Ничего не записано.',
    payload: v.object({ personId: F.uuid('названного человека') }),
  },
  GOAL_ELSEWHERE: {
    kind: 'conflict',
    label: 'Цель стоит в другом полисе',
    description:
      'Задача лежит в «Текущих» своего полиса или в его цели, а названная цель стоит в полисе polisId. Ничего не записано. Нужна задача там — поставь её там, createTask.',
    payload: v.object({ polisId: F.uuid('полиса, где стоит цель') }),
  },
  CLOSED: {
    kind: 'conflict',
    label: 'Задача закрыта',
    description:
      'Задача уже выполнена, отменена или от неё отказались — чем кончилось, говорит state: она больше не меняется. Кто и когда закрыл, скажет getTask. Нужно снова — поставь новую.',
    payload: v.object({ state: TaskStateText }),
  },
  NOTHING_CHANGED: {
    kind: 'conflict',
    label: 'Ничего не изменилось',
    description:
      'Задача уже там, куда её перемещают: в этой цели или в «Текущих» — своё перемещение прошло раньше. Новой записи не появилось.',
  },
});
