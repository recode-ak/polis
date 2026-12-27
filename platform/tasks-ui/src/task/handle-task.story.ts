import { StoryDef } from 'dmg-ui';
import { TaskScreenDef } from './task.screen';

export const HandleTaskStoryDef = StoryDef.define({
  name: 'handleTask',
  label: 'Поручение',
  description:
    'Человек смотрит поручение и решает: взять, выполнить, отказаться, отменить.',
  callers: ['user'],
  goal: 'чтобы дело сдвинулось и это видели все',
  start: TaskScreenDef,
  screens: [TaskScreenDef],
  outcomes: {
    left: {
      label: 'В начало',
      description: 'Человек ушёл к началу.',
      exits: [TaskScreenDef.exits.left],
      after: 'home',
    },
  },
});
