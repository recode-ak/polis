import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { TaskArDef } from '../task.ar';
import { TaskEvents } from '../task.events';
import { AppTaskInputFields, AppTaskOutcome } from '../task.state';
import { TaskNoticeEvents } from '../task-notice.events';

/** Право — приложение себя назвало, `ownerAlone`: проверяет сама операция. */
const CLOSE_APP_TASK = {
  name: 'closeAppTask',
  label: 'Закрыть задачу приложения',
  description:
    'Приложение закрывает свою открытую задачу по kind и key и говорит, чем она кончилась. Имя приложения берётся из подписи: чужую задачу с теми же kind и key это не заденет. Полис мог закрыться или перейти к другому приложению — открывшее закрывает всё равно. Такой открытой нет — closed: false, и это не ошибка: её закрыли раньше, и повтор безопасен. Закрытая не открывается.',
  type: 'command',
  aggregate: TaskArDef,
  callers: ['system'],
  visible: true,
  policy: allowAll,
  rules: [],
  input: actionInput({ ...AppTaskInputFields, outcome: AppTaskOutcome }),
  output: v.object({
    closed: v.pipe(
      v.boolean(),
      v.description('Закрыта сейчас; false — такой открытой не было'),
    ),
  }),
  errors: [],
  emits: [TaskEvents.appClosed, TaskNoticeEvents.settled],
} as const;

export const CloseAppTaskUcDef = UseCaseDef.define(CLOSE_APP_TASK);

/** Та же операция в договоре для других приложений. */
export const ExternalCloseAppTaskUcDef = UseCaseDef.define(CLOSE_APP_TASK);
