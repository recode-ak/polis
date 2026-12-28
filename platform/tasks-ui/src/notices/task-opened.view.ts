import { NotificationPresenter } from 'dmg-ui/chat-ui';
import { factLines } from '../words/fact-lines';
import { TaskOpenedNotificationDef } from './task-opened.notification';

const MANY = 'Предложено нескольким — сделает тот, кто возьмёт.';

export const TaskOpenedView = NotificationPresenter.for(
  TaskOpenedNotificationDef,
  ({ line, facts, many }) =>
    line === undefined
      ? 'Новая задача.'
      : [
          `Новая задача: ${line}`,
          ...factLines(facts),
          ...(many ? [MANY] : []),
        ].join('\n'),
);
