import { ScreenPresenter, TextBuilder, ViewRows } from 'dmg-ui/chat-ui';
import { TaskRefusals } from '../../words/task-refusals';
import { LISTED_DAYS } from '../words/calendar';
import { MyReportsScreenDef } from './my-reports.screen';

const EMPTY =
  'Записей нет. Сделал что-то без поручения — запиши, это увидят все.';

/** Список номерами: сами записи — в тексте, его беседа дописывает сама. */
export const MyReportsView = ScreenPresenter.of(MyReportsScreenDef, {
  caught: TaskRefusals.read,
  choices: { open: 'numbers' },
  render: ({ data }, kit) => {
    if (data === undefined) return kit.message(MyReportsScreenDef.label);
    const text = new TextBuilder()
      .bold(MyReportsScreenDef.label)
      .line()
      .text(`За последние ${LISTED_DAYS} дней`);
    if (data.reports.length === 0) text.paragraph().text(EMPTY);
    const { options } = ViewRows.of(kit.options).join('pages', [
      'previous',
      'next',
    ]);
    return kit.message(text.build(), options);
  },
});
