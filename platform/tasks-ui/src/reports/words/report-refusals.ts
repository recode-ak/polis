import { PolisErrors } from '@polis/domain/polis/contract';
import { ProjectErrors } from '@polis/domain/projects/contract';
import { ReportErrors } from '@polis/domain/reports/contract';
import { CoreErrors } from 'dmg-core';
import { LATE } from '../../words/task-refusals';

/** Правка или стирание не прошли: экран записи говорит это над свежей. */
export const REPORT_LATE = {
  erased: 'Запись уже стёрли.',
  same: 'Запись уже такая.',
  /** Верно и над стёртой, и над целой, и когда запись не перечиталась. */
  lost: 'Ответ на «Стереть» не пришёл. Если запись ещё на месте, повтори.',
  notYours: 'Исправить и стереть запись может только тот, кто её написал.',
} as const;

const UNAVAILABLE = {
  [CoreErrors.SERVICE_UNAVAILABLE.code]: LATE.unavailable,
};

/** Поле в форме одно: место и день меняют, выйдя из неё. */
const ELSEWHERE = 'Нажми «Отмена» и выбери другое место.';

/** Что сказать на отказ polis: код — слова. Внутренние: названы кнопки экранов. */
export const ReportRefusals = {
  /** Пишешь новую. */
  write: {
    ...UNAVAILABLE,
    [ReportErrors.ID_TAKEN.code]:
      'Эта запись уже есть, она в «Сделано мной». Новую начни оттуда.',
    [ReportErrors.ERASED.code]:
      'Эту запись уже стёрли. Новую начни из «Сделано мной».',
    [ReportErrors.GOAL_ELSEWHERE.code]:
      `Цель теперь в другом полисе. ${ELSEWHERE}`,
    [ProjectErrors.HAS_OWN_POLIS.code]:
      `У этой цели теперь свой полис. ${ELSEWHERE}`,
    [ProjectErrors.NOT_FOUND.code]: `Этой цели больше нет. ${ELSEWHERE}`,
    [ReportErrors.DAY_LATE.code]:
      'За этот день сюда уже не записать: место закрыли раньше. Нажми «Отмена» и выбери день пораньше или другое место.',
    [PolisErrors.OWNER_APP_OTHER.code]:
      `Здесь записи ведут в другом приложении. ${ELSEWHERE}`,
    [PolisErrors.NOT_FOUND.code]: 'Этого места больше нет.',
    [CoreErrors.ACCESS_DENIED.code]:
      `Ты здесь больше не состоишь. ${ELSEWHERE}`,
  },
  /** Исправляешь или стираешь. */
  amend: {
    ...UNAVAILABLE,
    [ReportErrors.NOT_FOUND.code]: 'Такой записи нет.',
    [ReportErrors.ERASED.code]: REPORT_LATE.erased,
    [ReportErrors.NOTHING_CHANGED.code]: REPORT_LATE.same,
    [CoreErrors.ACCESS_DENIED.code]: REPORT_LATE.notYours,
  },
} as const;
