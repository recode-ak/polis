import { NotificationPresenter } from 'dmg-ui/chat-ui';
import { TaskRefusedNotificationDef } from './task-refused.notification';

export const TaskRefusedView = NotificationPresenter.for(
  TaskRefusedNotificationDef,
  ({ text, who }) =>
    [`Отказ: ${text}`, `Кто: ${who}`, 'Задача ждёт остальных.'].join('\n'),
);
