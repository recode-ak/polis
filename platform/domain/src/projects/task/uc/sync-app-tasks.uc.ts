import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef } from '../../../polis/contract';
import { TaskArDef } from '../task.ar';
import { TaskEvents } from '../task.events';
import {
  AppTaskFields,
  AppTaskInput,
  AppTaskInputFields,
  AppTaskQuiet,
} from '../task.state';
import { TaskNoticeEvents } from '../task-notice.events';

/** Право — приложение себя назвало, `ownerAlone`: проверяет сама операция. */
const SYNC_APP_TASKS = {
  name: 'syncAppTasks',
  label: 'Сверить задачи приложения',
  description:
    'Приложение называет все свои открытые задачи одного вида, во всех полисах сразу, и open-polis приводит свои к этому списку: недостающие открывает, отличающиеся меняет, не названные закрывает — cancelled. Пустой список закрывает все этого вида. Другие виды и чужие задачи не тронуты; имя приложения берётся из подписи. Список верен на миг, когда собран: открытую после этого сверка закроет, закрытую — откроет заново. Поэтому от сбора списка до ответа сверки не открывай и не закрывай задачи этого вида: веди их одной очередью. Правила строки — как у openAppTask: отказали полис, цель или право — строка не записана и названа в refused с кодом, остальные прошли, а открытая задача с её ключом остаётся как была. Ошибка формы — отказ всей сверке, INPUT_VALIDATION, и ничего не записано; строку называет issues[].path. Форма: kind, key и text — от 1 до 500 знаков, в personIds хотя бы один человек, ключи в списке разные. Перемены пишутся одной записью: задачи — все или ни одной, затем их история, затем события приложению. Ошибка SERVER_INTERNAL: не записано ничего или задачи уже записаны, а история и события — нет; повтор с новым списком откроет и закроет недостающее, вторых задач не появится, но истории и событий о записанном не пришлёт. Успех значит, что записаны задачи и история; события могли не уйти, повтор не пришлёт и их, след — только в логе сервиса. Всё уже так — нули и ничего не записано. О каждом, кому задача досталась впервые, приложению уходит событие opened, как у openAppTask; quiet, один на всю сверку, их отменяет. В списке — до тысячи строк; делить его на части нельзя: каждая закрыла бы остальные.',
  type: 'command',
  aggregate: TaskArDef,
  callers: ['system'],
  visible: true,
  policy: allowAll,
  rules: [],
  input: actionInput({
    kind: AppTaskInputFields.kind,
    items: v.pipe(
      v.array(v.strictObject(AppTaskInput)),
      v.check(
        (items) => new Set(items.map(({ key }) => key)).size === items.length,
        'Ключ повторён: у каждой задачи вида он свой',
      ),
      v.description('Все открытые задачи этого вида; пусто — открытых нет'),
    ),
    quiet: AppTaskQuiet,
  }),
  output: v.object({
    opened: F.int('Сколько задач открыто'),
    closed: F.int('Сколько закрыто: в списке их не было'),
    refused: v.pipe(
      v.array(
        v.object({
          key: AppTaskFields.key,
          code: v.pipe(
            v.string(),
            v.description(
              'Код отказа: ACCESS_DENIED — полис ведёт другое приложение или хозяин у него не назван; POLIS_NOT_FOUND, POLIS_CLOSED, PROJECT_NOT_FOUND, PROJECT_HAS_OWN_POLIS, TASK_GOAL_ELSEWHERE, PROJECT_CLOSED, PROJECT_GOAL_WRONG_STATE — как у openAppTask; могут появиться новые',
            ),
          ),
        }),
      ),
      v.description('Строки, которые не записаны, и почему'),
    ),
  }),
  errors: [],
  emits: [
    TaskEvents.appOpened,
    TaskEvents.appChanged,
    TaskEvents.appClosed,
    TaskNoticeEvents.opened,
    TaskNoticeEvents.settled,
  ],
} as const;

export const SyncAppTasksUcDef = UseCaseDef.define({
  ...SYNC_APP_TASKS,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalSyncAppTasksUcDef = UseCaseDef.define(SYNC_APP_TASKS);
