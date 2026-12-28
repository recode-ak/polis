import { ScreenPresenter, TextBuilder } from 'dmg-ui/chat-ui';
import { appendFacts } from '../../words/fact-lines';
import { ReportRefusals } from '../words/report-refusals';
import { ReportScreenDef } from './report.screen';

export const ReportView = ScreenPresenter.of(ReportScreenDef, {
  caught: ReportRefusals.amend,
  render: ({ data }, kit) => {
    if (data === undefined) return kit.message(ReportScreenDef.label);
    const { when, where, words } = data;
    const text = new TextBuilder().bold(ReportScreenDef.label).line();
    appendFacts(text, [
      { label: 'Когда', text: when },
      { label: 'Где', text: where },
      ...(words === undefined ? [] : [{ label: 'Сделано', text: words }]),
    ]);
    if (words === undefined) text.paragraph().text('Запись стёрта');
    return kit.message(text.build(), kit.options);
  },
});
