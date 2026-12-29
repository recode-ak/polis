import { ErrorDef } from 'dmg-core';

export const CompanyWeekErrors = ErrorDef.define('COMPANY_WEEK', {
  NOT_COMPANY: {
    kind: 'conflict',
    label: 'Полис — не компания',
    description:
      'День и час отчёта за неделю — у компании, одни на всё, что внутри неё, кроме вложенных компаний; у подразделения и проекта своих нет. Ничего не записано. Какой компании этот полис, скажет getWeekTime: пришли её polisId.',
  },
  TIME_SAME: {
    kind: 'conflict',
    label: 'День и час уже такие',
    description:
      'У компании уже названы эти день недели и час, а при time: null — уже действуют обычные. Ничего не записано. Кто и когда назвал, скажет getWeekTime.',
  },
});
