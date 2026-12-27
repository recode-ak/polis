import { type AnyStoryDef, StoryDef } from 'dmg-ui';
import { HandleTaskStoryDef } from '../task/handle-task.story';
import { NewTaskScreenDef } from './new-task.screen';

export const GiveTaskStoryDef = StoryDef.define({
  name: 'giveTask',
  label: 'Поставить задачу',
  description: 'Человек поручает дело одному или предлагает нескольким.',
  callers: ['user'],
  goal: 'чтобы дело сделал тот, кому его поручили',
  start: NewTaskScreenDef,
  screens: [NewTaskScreenDef],
  leads: (): readonly AnyStoryDef[] => [HandleTaskStoryDef],
  outcomes: {
    left: {
      label: 'В начало',
      description: 'Человек ушёл к началу.',
      exits: [NewTaskScreenDef.exits.left],
      after: 'home',
    },
  },
});
