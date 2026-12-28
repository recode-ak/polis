import { ScreenPresenter, TextBuilder } from 'dmg-ui/chat-ui';
import { appendFacts } from '../words/fact-lines';
import { TaskRefusals } from '../words/task-refusals';
import { TaskScreenDef } from './task.screen';

export const TaskView = ScreenPresenter.of(TaskScreenDef, {
  caught: { ...TaskRefusals.decide, ...TaskRefusals.open },
  render: ({ data }, kit) => {
    if (data === undefined) return kit.message(TaskScreenDef.label);
    const text = new TextBuilder()
      .bold(data.text)
      .line()
      .text(data.state)
      .paragraph();
    appendFacts(text, data.facts);
    if (data.vacant) text.paragraph().text('Делать некому.');
    if (data.erased) text.paragraph().text('Отчёт стёрт');
    return kit.message(text.build(), kit.options);
  },
});
