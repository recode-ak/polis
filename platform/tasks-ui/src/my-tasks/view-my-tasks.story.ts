import { type AnyStoryDef, StoryDef } from 'dmg-ui';
import { ViewAuthoredTasksStoryDef } from '../authored-tasks/view-authored-tasks.story';
import { GiveTaskStoryDef } from '../new-task/give-task.story';
import { HandleTaskStoryDef } from '../task/handle-task.story';
import { MyTasksScreenDef } from './my-tasks.screen';

export const ViewMyTasksStoryDef = StoryDef.define({
  name: 'viewMyTasks',
  label: 'Мои задачи',
  description: 'Человек разбирает задачи, которые ждут его.',
  callers: ['user'],
  goal: 'чтобы не упустить то, что ждёт меня',
  start: MyTasksScreenDef,
  screens: [MyTasksScreenDef],
  leads: (): readonly AnyStoryDef[] => [
    HandleTaskStoryDef,
    GiveTaskStoryDef,
    ViewAuthoredTasksStoryDef,
  ],
  outcomes: {
    left: {
      label: 'В начало',
      description: 'Человек ушёл к началу.',
      exits: [MyTasksScreenDef.exits.left],
      after: 'home',
    },
  },
});
