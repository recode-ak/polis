import { type AnyStoryDef, StoryDef } from 'dmg-ui';
import { GiveTaskStoryDef } from '../new-task/give-task.story';
import { HandleTaskStoryDef } from '../task/handle-task.story';
import { AuthoredTasksScreenDef } from './authored-tasks.screen';

export const ViewAuthoredTasksStoryDef = StoryDef.define({
  name: 'viewAuthoredTasks',
  label: 'Я поручил',
  description: 'Человек смотрит, что стало с его поручениями.',
  callers: ['user'],
  goal: 'чтобы знать, что из порученного сделано',
  start: AuthoredTasksScreenDef,
  screens: [AuthoredTasksScreenDef],
  leads: (): readonly AnyStoryDef[] => [HandleTaskStoryDef, GiveTaskStoryDef],
  outcomes: {
    left: {
      label: 'В начало',
      description: 'Человек ушёл к началу.',
      exits: [AuthoredTasksScreenDef.exits.left],
      after: 'home',
    },
  },
});
