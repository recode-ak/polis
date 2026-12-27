import { NotificationPresenter } from 'dmg-ui/chat-ui';
import { factLines } from '../words/fact-lines';
import { TaskOpenedNotificationDef } from './task-opened.notification';
import { TaskRefusedNotificationDef } from './task-refused.notification';
import { TaskSettledNotificationDef } from './task-settled.notification';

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

export const TaskSettledView = NotificationPresenter.for(
  TaskSettledNotificationDef,
  ({ head, text, facts }) =>
    [`${head}: ${text}`, ...factLines(facts)].join('\n'),
);

export const TaskRefusedView = NotificationPresenter.for(
  TaskRefusedNotificationDef,
  ({ text, who }) =>
    [`Отказ: ${text}`, `Кто: ${who}`, 'Задача ждёт остальных.'].join('\n'),
);
