import { TaskErrors } from '@polis/domain/projects/contract';
import type { DataOf } from 'dmg-ui';
import { ScreenPresenter, TextBuilder, ViewRows } from 'dmg-ui/chat-ui';
import { appendFacts } from '../words/fact-lines';
import { joinNames } from '../words/names';
import { TaskRefusals } from '../words/task-refusals';
import { NewTaskScreenDef } from './new-task.screen';

type Data = DataOf<typeof NewTaskScreenDef>;

const { give } = TaskRefusals;
const ID_TAKEN = TaskErrors.ID_TAKEN.code;
const PERSON_NOT_HERE = TaskErrors.PERSON_NOT_HERE.code;

const NOWHERE = 'Поручать можно там, где ты состоишь. Сейчас такого места нет.';
const WHOM =
  'Кому поручить? Отметь одного — он и делает; нескольких — сделает тот, кто возьмёт.';

const chosenLine = ({ chosen }: Data): string => {
  const said = joinNames(chosen.map(({ name }) => name));
  return chosen.length === 1
    ? `Делает: ${said}`
    : `Возьмёт кто-то один: ${said}`;
};

export const NewTaskView = ScreenPresenter.of(NewTaskScreenDef, {
  caught: {
    ...give,
    [ID_TAKEN]:
      'Эта задача уже поставлена, она есть в «Я поручил». Для новой отметь людей заново.',
    [PERSON_NOT_HERE]: `${give[PERSON_NOT_HERE]} Нажми «Отмена» и отметь людей заново.`,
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
