import { ChatViews } from 'dmg-ui/chat-ui';
import { AuthoredTasksView } from './authored-tasks/authored-tasks.view';
import { MyTasksView } from './my-tasks/my-tasks.view';
import { NewTaskView } from './new-task/new-task.view';
import { TaskOpenedView } from './notices/task-opened.view';
import { TaskRefusedView } from './notices/task-refused.view';
import { TaskSettledView } from './notices/task-settled.view';
import { TaskView } from './task/task.view';
import { TasksUiModuleDef } from './tasks.ui-module';

/** Как всё это выглядит в беседе. */
export const tasksChatViews = ChatViews.of(TasksUiModuleDef, [
  MyTasksView,
  TaskView,
  AuthoredTasksView,
  NewTaskView,
  TaskOpenedView,
  TaskSettledView,
  TaskRefusedView,
]);
