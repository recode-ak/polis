import { NotificationPresenter } from 'dmg-ui/chat-ui';
import { factLines } from '../words/fact-lines';
import { TaskSettledNotificationDef } from './task-settled.notification';

export const TaskSettledView = NotificationPresenter.for(
  TaskSettledNotificationDef,
  ({ head, text, facts }) =>
    [`${head}: ${text}`, ...factLines(facts)].join('\n'),
);
