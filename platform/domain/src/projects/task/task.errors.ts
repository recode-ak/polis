import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';
import { AppTaskFields, TaskFields, TaskStateText } from './task.state';

export const TaskErrors = ErrorDef.define('TASK', {
  NOT_FOUND: {
    kind: 'not_found',
    label: 'Задачи нет',
    description: 'Задачи с таким идентификатором нет.',
    payload: v.object({ taskId: F.uuid('задачи') }),
  },
  OF_APP: {
    kind: 'conflict',
    label: 'Задача приложения',
    description:
      'Задачу открыло приложение app: меняет и закрывает её оно само, а людям её не взять, не выполнить, не отклонить, не поправить, не поручить другому, не переместить, не отменить и целью не сделать. Ничего не записано. Сделай само дело в приложении — app, kind, key и refs в getTask говорят какое, — и задача закроется.',
    payload: v.object({ app: AppTaskFields.name }),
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
      'Поручают члену полиса или его нынешнему участнику, а названный — ни то ни другое или уже ушёл; в списке personIds таких может быть и несколько, здесь — первый. Кто в полисе, скажут getPolis и getParticipants. Ничего не записано.',
    payload: v.object({ personId: F.uuid('названного человека') }),
  },
  PEOPLE_ABSENT: {
    kind: 'conflict',
    label: 'Не сказано, кому поручить',
    description:
      'Человек ставит задачу людям: назови исполнителя, assigneeId, или список, personIds. Без людей задачу ставит только агент — себе, по поручению человека. Ничего не записано.',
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
      'Задача уже выполнена, отменена, стала целью или от неё отказались все, кому поручали, — чем кончилось, говорит state: она больше не меняется, и взять её нельзя. Стала целью — projectId говорит какой; повтору turnIntoGoal это и есть ответ. Кто и когда закрыл, скажет getTask. Нужно снова — поставь новую.',
    payload: v.object({
      state: TaskStateText,
      projectId: TaskFields.becameId,
    }),
  },
  NOT_DONE: {
    kind: 'conflict',
    label: 'Задача не выполнена человеком',
    description:
      'Слова о сделанном бывают только у поручения, которое человек закрыл выполненным, а это открыто, отменено, отклонено или стало целью, — что с ним, говорит state. Либо задачу открыло приложение: слов у неё нет, хоть state и done. Ничего не записано. Открытую закрывают вместе со словами — completeTask с words.',
    payload: v.object({ state: TaskStateText }),
  },
  INSIDE_GOAL: {
    kind: 'conflict',
    label: 'Задача лежит в цели',
    description:
      'Целью делают только задачу из «Текущих», а эта лежит в цели goalId. Ничего не записано. Нужна цель внутри той же цели — заведи её, addGoal, а задачу отмени; нужна верхняя — перемести задачу в «Текущие», moveTask с goalId: null, и сделай целью.',
    payload: v.object({ goalId: TaskFields.goalId }),
  },
  NOTHING_CHANGED: {
    kind: 'conflict',
    label: 'Ничего не изменилось',
    description:
      'Задача уже такая — своё действие прошло раньше: лежит, куда её перемещают; исполнитель — тот, кого назначают, хоть он и взял сам; список — те же люди, кто в силе, хоть её уже взяли; текст и срок — прежние, или правка пуста; слова о сделанном — те же. Новой записи не появилось.',
  },
  TAKEN: {
    kind: 'conflict',
    label: 'Задачу уже делают',
    description:
      'У задачи есть исполнитель, assigneeId: её взял другой из списка или назначили его. Если это сам человек — он уже взял раньше. Ничего не записано. Передать её другому может автор или организатор — assignTask.',
    payload: v.object({ assigneeId: TaskFields.assigneeId }),
  },
  ALREADY_DECLINED: {
    kind: 'conflict',
    label: 'От задачи уже отказался',
    description:
      'Человек из списка уже отказался от этой задачи — свой отказ прошёл раньше — и сам передумать не может: ни взять её, ни отказаться снова. Новой записи не появилось. Поручить её ему заново может автор или организатор — assignTask.',
  },
});
