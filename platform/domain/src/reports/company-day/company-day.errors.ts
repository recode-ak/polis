import { ErrorDef } from 'dmg-core';

export const CompanyDayErrors = ErrorDef.define('COMPANY_DAY', {
  NOT_COMPANY: {
    kind: 'conflict',
    label: 'Полис — не компания',
    description:
      'Час итога дня — у компании, один на всё, что внутри неё, кроме вложенных компаний; у подразделения и проекта своего нет. Ничего не записано. Какой компании этот полис, скажет getSummaryTime: пришли её polisId.',
  },
  TIME_SAME: {
    kind: 'conflict',
    label: 'Час уже такой',
    description:
      'У компании уже назван этот час в этом поясе. Ничего не записано. Кто и когда назвал, скажет getSummaryTime.',
  },
});
