import { ScreenPresenter, TextBuilder, ViewRows } from 'dmg-ui/chat-ui';
import { TaskRefusals } from '../words/task-refusals';
import { AuthoredTasksScreenDef } from './authored-tasks.screen';

/** Список номерами: сами поручения — в тексте, его беседа дописывает сама. */
export const AuthoredTasksView = ScreenPresenter.of(AuthoredTasksScreenDef, {
  caught: TaskRefusals.read,
  choices: { open: 'numbers' },
  render: ({ data }, kit) => {
    if (data === undefined) return kit.message(AuthoredTasksScreenDef.label);
    const { opened, closed } = data;
    const text = new TextBuilder().bold(AuthoredTasksScreenDef.label);
    if (opened + closed === 0) text.paragraph().text('Поручений пока нет.');
    else text.line().text(`Открыто ${opened}, закрыто ${closed}`);
    const { options } = ViewRows.of(kit.options).join('pages', [
      'previous',
      'next',
    ]);
    return kit.message(text.build(), options);
  },
});
