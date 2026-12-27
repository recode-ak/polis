import { UiModuleDef } from 'dmg-ui';
import { AuthoredTasksScreenDef } from './authored-tasks/authored-tasks.screen';
import { ViewAuthoredTasksStoryDef } from './authored-tasks/view-authored-tasks.story';
import { MyTasksScreenDef } from './my-tasks/my-tasks.screen';
import { ViewMyTasksStoryDef } from './my-tasks/view-my-tasks.story';
import { GiveTaskStoryDef } from './new-task/give-task.story';
import { NewTaskScreenDef } from './new-task/new-task.screen';
import { TaskOpenedNotificationDef } from './notices/task-opened.notification';
import { TaskRefusedNotificationDef } from './notices/task-refused.notification';
import { TaskSettledNotificationDef } from './notices/task-settled.notification';
import { HandleTaskStoryDef } from './task/handle-task.story';
import { TaskScreenDef } from './task/task.screen';
import { TaskKindSocketDef } from './task-kind.socket';

/** Экраны задач open-polis; вход, команду и пункт меню даёт приложение. */
export const TasksUiModuleDef = UiModuleDef.define({
  name: 'polisTasks',
  label: 'Задачи',
  description:
    'Что ждёт человека, что он поручил и уведомления о том и другом.',
  suppliedBy: 'open-polis',
  screens: [
    MyTasksScreenDef,
    TaskScreenDef,
    AuthoredTasksScreenDef,
    NewTaskScreenDef,
  ],
  stories: [
    ViewMyTasksStoryDef,
    HandleTaskStoryDef,
    ViewAuthoredTasksStoryDef,
    GiveTaskStoryDef,
  ],
  notifications: [
    TaskOpenedNotificationDef,
    TaskSettledNotificationDef,
    TaskRefusedNotificationDef,
  ],
  sockets: [TaskKindSocketDef],
});
