import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';
import { ReportFields } from './report.state';

export const ReportErrors = ErrorDef.define('REPORT', {
  NOT_FOUND: {
    kind: 'not_found',
    label: 'Отчёта нет',
    description: 'Отчёта с таким идентификатором нет.',
    payload: v.object({ reportId: F.uuid('отчёта') }),
  },
  ID_TAKEN: {
    kind: 'conflict',
    label: 'Id занят другим отчётом',
    description:
      'Под этим id уже записано другое: иной полис, цель, день, человек, записавший, слова или минуты, — и то, что совпало лишь с прежней редакцией. Ничего не записано. Исправить слова — reviseReport; нужен ещё один отчёт — пришли его с другим id.',
    payload: v.object({ reportId: F.uuid('отчёта') }),
  },
  ERASED: {
    kind: 'conflict',
    label: 'Отчёт стёрт',
    description:
      'Записавший стёр слова этого отчёта: правка и повтор их не вернут. Ничего не записано. Сказать заново — новым отчётом, с другим id.',
  },
  DAY_LATE: {
    kind: 'conflict',
    label: 'День позже годного',
    description:
      'Отчёт пишут за день не позже latest: это самое раннее из трёх — завтра по UTC, день после закрытия цели и день после закрытия полиса. День закрытия — когда его записали, а не когда случилось. Ничего не записано. Прошлое не ограничено.',
    payload: v.object({
      latest: v.pipe(
        ReportFields.day,
        v.description('Последний день, за который отчёт примут, ГГГГ-ММ-ДД'),
      ),
    }),
  },
  GOAL_ELSEWHERE: {
    kind: 'conflict',
    label: 'Цель стоит в другом полисе',
    description:
      'Отчёт пишут к полису или к его цели, а названная цель стоит в полисе polisId. Ничего не записано. Пришли тот же отчёт с этим polisId.',
    payload: v.object({ polisId: F.uuid('полиса, где стоит цель') }),
  },
  NOTHING_CHANGED: {
    kind: 'conflict',
    label: 'Ничего не изменилось',
    description:
      'Слова отчёта, строки о людях и минуты уже такие — своя правка прошла раньше. Новой редакции не появилось.',
  },
  NOT_SUMMARY: {
    kind: 'conflict',
    label: 'Отчёт об одном человеке',
    description:
      'Строки people бывают только у общего отчёта, а этот — о труде одного человека. Ничего не записано. Пришли правку без people.',
  },
  NO_MINUTES: {
    kind: 'conflict',
    label: 'Минут здесь не бывает',
    description:
      'Минуты бывают только у отчёта приложения, а этот записал человек. Ничего не записано. Пришли правку без minutes.',
  },
  OVER_DAY: {
    kind: 'conflict',
    label: 'Больше суток',
    description:
      'Отчёт — о труде одного человека за день, а минут названо больше 1440: столько в сутках нет. Ничего не записано. Пришли его время за этот день, а не сумму по людям.',
  },
});
