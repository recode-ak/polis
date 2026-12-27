import { PolisErrors } from '@polis/domain/polis/contract';
import { TaskErrors } from '@polis/domain/projects/contract';
import { CoreErrors } from 'dmg-core';
import type { DataOf } from 'dmg-ui';
import { ScreenPresenter, TextBuilder, ViewRows } from 'dmg-ui/chat-ui';
import { appendFacts } from '../words/fact-lines';
import { UNAVAILABLE } from '../words/texts';
import { NewTaskScreenDef } from './new-task.screen';

type Data = DataOf<typeof NewTaskScreenDef>;

const NOWHERE = 'Поручать можно там, где ты состоишь. Сейчас такого места нет.';
const WHOM =
  'Кому поручить? Отметь одного — он и делает; нескольких — сделает тот, кто возьмёт.';

/** Имён в строке отмеченных; остальные — числом. */
const MAX_NAMES = 20;

const chosenLine = ({ chosen }: Data): string => {
  const names = chosen.slice(0, MAX_NAMES).map(({ name }) => name);
  const more = chosen.length - names.length;
  const said = `${names.join(', ')}${more > 0 ? ` и ещё ${more}` : ''}`;
  return chosen.length === 1
    ? `Делает: ${said}`
    : `Возьмёт кто-то один: ${said}`;
};

export const NewTaskView = ScreenPresenter.of(NewTaskScreenDef, {
  caught: {
    ...UNAVAILABLE,
    [TaskErrors.ID_TAKEN.code]:
      'Эта задача уже поставлена, она есть в «Я поручил». Для новой отметь людей заново.',
    [TaskErrors.PERSON_NOT_HERE.code]:
      'Кто-то из отмеченных здесь больше не состоит. Нажми «Отмена» и отметь людей заново.',
    [PolisErrors.OWNER_APP_OTHER.code]:
      'Здесь задачи ставят в другом приложении.',
    [PolisErrors.CLOSED.code]:
      'Здесь уже всё закрыто: новую задачу не поставить.',
    [PolisErrors.NOT_FOUND.code]: 'Этого места больше нет.',
    [CoreErrors.ACCESS_DENIED.code]:
      'Ты здесь больше не состоишь, поставить задачу не выйдет.',
  },
  render: ({ data }, kit) => {
    if (data === undefined) return kit.message(NewTaskScreenDef.label);
    const { polis, polises, chosen } = data;
    const text = new TextBuilder().bold(NewTaskScreenDef.label);
    if (polis === undefined) {
      text.paragraph().text(polises.length === 0 ? NOWHERE : 'Где?');
    } else {
      text.line();
      appendFacts(text, [{ label: 'Где', text: polis.name }]);
      text.paragraph().text(chosen.length === 0 ? WHOM : chosenLine(data));
    }
    const { options } = ViewRows.of(kit.options).join('pages', [
      'previous',
      'next',
    ]);
    return kit.message(text.build(), options);
  },
});
