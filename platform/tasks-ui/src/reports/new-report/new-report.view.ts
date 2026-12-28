import { ScreenPresenter, TextBuilder, ViewRows } from 'dmg-ui/chat-ui';
import { appendFacts } from '../../words/fact-lines';
import { LISTED_DAYS } from '../words/calendar';
import { ReportRefusals } from '../words/report-refusals';
import { NewReportScreenDef } from './new-report.screen';

const NOWHERE =
  'Записать можно там, где ты состоишь или участвуешь. Сейчас такого места нет.';

const UNLISTED = `В «Сделано мной» этой записи не будет: там последние ${LISTED_DAYS} дней. Коллеги её увидят.`;

export const NewReportView = ScreenPresenter.of(NewReportScreenDef, {
  caught: ReportRefusals.write,
  render: ({ data }, kit) => {
    if (data === undefined) return kit.message(NewReportScreenDef.label);
    const { polis, place, places, when, unlisted } = data;
    const text = new TextBuilder().bold(NewReportScreenDef.label);
    if (place !== undefined) {
      text.line();
      appendFacts(text, [
        { label: 'Где', text: place.name },
        { label: 'Когда', text: when },
      ]);
      if (unlisted) text.paragraph().text(UNLISTED);
    } else if (polis !== undefined) {
      text.line();
      appendFacts(text, [{ label: 'Где', text: polis.name }]);
      text.paragraph().text('К какой цели?');
    } else {
      text.paragraph().text(places.length === 0 ? NOWHERE : 'Где сделано?');
    }
    const { options } = ViewRows.of(kit.options).join('pages', [
      'previous',
      'next',
    ]);
    return kit.message(text.build(), options);
  },
});
