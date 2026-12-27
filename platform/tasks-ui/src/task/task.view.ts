import { PolisErrors } from '@polis/domain/polis/contract';
import { TaskErrors } from '@polis/domain/projects/contract';
import { ScreenPresenter, TextBuilder } from 'dmg-ui/chat-ui';
import { appendFacts } from '../words/fact-lines';
import { UNAVAILABLE } from '../words/texts';
import { TaskScreenDef } from './task.screen';

const GONE = 'Такой задачи нет.';

export const TaskView = ScreenPresenter.of(TaskScreenDef, {
  caught: {
    ...UNAVAILABLE,
    [TaskErrors.NOT_FOUND.code]: GONE,
    [PolisErrors.NOT_FOUND.code]: GONE,
  },
  render: ({ data }, kit) => {
    if (data === undefined) return kit.message(TaskScreenDef.label);
    const text = new TextBuilder()
      .bold(data.text)
      .line()
      .text(data.state)
      .paragraph();
    appendFacts(text, data.facts);
    if (data.vacant) text.paragraph().text('Делать некому.');
    return kit.message(text.build(), kit.options);
  },
});
