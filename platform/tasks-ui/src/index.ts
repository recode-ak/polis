/**
 * Задачи для приложений — вход `open-polis/tasks-ui`: сначала заготовка,
 * готовые экраны, за ней кирпичи, из которых она собрана. Каждое имя — договор.
 */
export { AuthoredTasksScreenDef } from './authored-tasks/authored-tasks.screen';
export { ViewAuthoredTasksStoryDef } from './authored-tasks/view-authored-tasks.story';
export { MyTasksScreenDef } from './my-tasks/my-tasks.screen';
export { ViewMyTasksStoryDef } from './my-tasks/view-my-tasks.story';
export { GiveTaskStoryDef } from './new-task/give-task.story';
export { NewTaskScreenDef } from './new-task/new-task.screen';
export { TaskOpenedNotificationDef } from './notices/task-opened.notification';
export { TaskRefusedNotificationDef } from './notices/task-refused.notification';
export { TaskSettledNotificationDef } from './notices/task-settled.notification';
export { OwnTasks, type TaskAddress } from './own-tasks';
export { stillWaits } from './still-waits';
export { HandleTaskStoryDef } from './task/handle-task.story';
export { TaskScreenDef } from './task/task.screen';
export { taskActions } from './task-actions';
export { TaskKindSocketDef } from './task-kind.socket';
export { TaskPlaces } from './task-places';
export { TasksUiModuleDef } from './tasks.ui-module';
export { tasksChatViews } from './tasks-chat.views';
export { tasksCodes } from './tasks-codes';
export { TaskFactsVo, TaskFactVo } from './words/fact';
export { appendFacts, factLines } from './words/fact-lines';
export { TaskRefusals } from './words/task-refusals';
export { TaskWords } from './words/task-words';
