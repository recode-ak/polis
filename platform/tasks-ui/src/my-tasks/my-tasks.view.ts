import type { DataOf } from 'dmg-ui';
import {
  PlugLines,
  ScreenPresenter,
  TextBuilder,
  ViewRows,
} from 'dmg-ui/chat-ui';
import { appendFacts } from '../words/fact-lines';
import { TaskRefusals } from '../words/task-refusals';
import { MyTasksScreenDef } from './my-tasks.screen';

type Data = DataOf<typeof MyTasksScreenDef>;
type Card = NonNullable<Data['card']>;

const DECIDE = 'decide';
const EMPTY = 'Ничего не ждёт. Когда появится задача, она будет здесь.';

const GONE = 'Эта задача тебя больше не ждёт.';

const OFFERED = 'Её ещё никто не взял — можешь взять ты.';

const appendCard = (text: TextBuilder, card: Card) => {
  if (card.kind === 'plain') {
    text.bold(card.text).line();
    appendFacts(text, [...card.facts, card.waits]);
    return card.offered ? text.paragraph().text(OFFERED) : text;
  }
  const { title = '', lines = [], facts = [] } = card.case.texts;
  text.bold(title);
  if (lines.length > 0) appendFacts(text.line(), lines);
  appendFacts(text.paragraph(), [...facts, card.waits]);
  const choices = PlugLines.variants(card.case);
  if (choices.length > 0) text.paragraph().text(choices.join('\n'));
  return text;
};

/** Решения карточки — первым рядом: ради них экран и открыт. */
export const MyTasksView = ScreenPresenter.of(MyTasksScreenDef, {
  caught: TaskRefusals.read,
  render: ({ data }, kit) => {
    if (data === undefined) return kit.message(MyTasksScreenDef.label);
    const { card, page, total, more, gone } = data;
    const text = new TextBuilder();
    if (card === undefined) {
      text
        .bold(MyTasksScreenDef.label)
        .paragraph()
        .text(gone ? GONE : EMPTY);
      return kit.message(text.build(), kit.options);
    }
    text
      .bold(`${MyTasksScreenDef.label} · ${page + 1} из ${total}`)
      .paragraph();
    appendCard(text, card);
    if (more) {
      text
        .paragraph()
        .text(`Это первые ${total}: остальные появятся, когда разберёшь эти.`);
    }
    const decide =
      card.kind === 'case' ? card.case.variants.map((one) => one.action) : [];
    const { options } = ViewRows.of(kit.options)
      .join(DECIDE, decide)
      .join('pages', ['previous', 'next']);
    return kit.message(text.build(), [
      ...options.filter(({ row }) => row === DECIDE),
      ...options.filter(({ row }) => row !== DECIDE),
    ]);
  },
});
