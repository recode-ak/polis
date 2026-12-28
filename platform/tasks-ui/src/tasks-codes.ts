import type { Logger } from 'dmg-core/app';
import { CodeLoader, CodeLoaders } from 'dmg-ui';
import { AuthoredTasksScreenDef } from './authored-tasks/authored-tasks.screen';
import { MyTasksScreenDef } from './my-tasks/my-tasks.screen';
import { NewTaskScreenDef } from './new-task/new-task.screen';
import { TaskOpenedNotificationDef } from './notices/task-opened.notification';
import { TaskRefusedNotificationDef } from './notices/task-refused.notification';
import { TaskSettledNotificationDef } from './notices/task-settled.notification';
import { TaskScreenDef } from './task/task.screen';
import { TasksUiModuleDef } from './tasks.ui-module';

/** Чем приложение подключает экраны. */
type TasksCodesSpec = {
  /** Имя, под которым приложение открывает задачи и ведёт полисы. */
  readonly app: string;
  /** Лог приложения: сюда пишется, почему упала карточка вида. */
  readonly logger: Logger;
};

export const tasksCodes = ({ app, logger }: TasksCodesSpec): CodeLoaders =>
  CodeLoaders.of(TasksUiModuleDef, [
    CodeLoader.screen(
      MyTasksScreenDef,
      async () =>
        new (await import('./my-tasks/my-tasks.scode')).MyTasksScreenCode({
          app,
          logger,
        }),
    ),
    CodeLoader.screen(
      TaskScreenDef,
      async () => new (await import('./task/task.scode')).TaskScreenCode(app),
    ),
    CodeLoader.screen(
      AuthoredTasksScreenDef,
      async () =>
        new (
          await import('./authored-tasks/authored-tasks.scode')
        ).AuthoredTasksScreenCode(app),
    ),
    CodeLoader.screen(
      NewTaskScreenDef,
      async () =>
        new (await import('./new-task/new-task.scode')).NewTaskScreenCode(app),
    ),
    CodeLoader.notification(
      TaskOpenedNotificationDef,
      async () =>
        new (
          await import('./notices/task-opened.ncode')
        ).TaskOpenedNotificationCode(logger),
    ),
    CodeLoader.notification(
      TaskSettledNotificationDef,
      async () =>
        new (
          await import('./notices/task-settled.ncode')
        ).TaskSettledNotificationCode(),
    ),
    CodeLoader.notification(
      TaskRefusedNotificationDef,
      async () =>
        new (
          await import('./notices/task-refused.ncode')
        ).TaskRefusedNotificationCode(),
    ),
  ]);
