import { PolisErrors } from '@polis/domain/polis/contract';
import { TaskErrors } from '@polis/domain/projects/contract';
import { CoreErrors } from 'dmg-core';

const GONE = 'Такой задачи нет.';

/** Решение не прошло: экран поручения говорит это над свежей задачей. */
export const LATE = {
  unavailable: 'Задачи временно недоступны. Попробуй чуть позже.',
  /** Не «недоступны»: операция могла пройти, и карточка это покажет. */
  lost: 'Ответ не пришёл. Проверь, прошло ли, и попробуй ещё раз.',
  closed: 'Задачу уже закрыли.',
  taken: 'Задачу уже делают.',
  declined: 'От этой задачи уже был отказ.',
  elsewhere: 'Эту задачу ведут в другом приложении.',
  ofApp: 'Эту задачу закроет само приложение.',
  notYours:
    'Тебе её уже не изменить: задачу передали другим или ты там больше не состоишь.',
  notDone: 'У этой задачи отчёта нет.',
} as const;

/** polis не ответил: платформа сама добавит «Повторить» и «В начало». */
const UNAVAILABLE = {
  [CoreErrors.SERVICE_UNAVAILABLE.code]: LATE.unavailable,
};

/**
 * Что сказать человеку на отказ polis: код — слова. Один и тот же отказ в
 * разных местах значит разное, поэтому таблиц три.
 */
export const TaskRefusals = {
  /** Читаешь список. */
  read: UNAVAILABLE,
  /**
   * Открываешь поручение и решаешь: взять, выполнить, отказаться, отменить;
   * говоришь, что сделано, или стираешь.
   */
  decide: {
    ...UNAVAILABLE,
    [TaskErrors.NOT_FOUND.code]: GONE,
    [PolisErrors.NOT_FOUND.code]: GONE,
    [TaskErrors.CLOSED.code]: LATE.closed,
    [TaskErrors.TAKEN.code]: LATE.taken,
    [TaskErrors.ALREADY_DECLINED.code]: LATE.declined,
    [PolisErrors.OWNER_APP_OTHER.code]: LATE.elsewhere,
    [TaskErrors.OF_APP.code]: LATE.ofApp,
    [CoreErrors.ACCESS_DENIED.code]: LATE.notYours,
    [TaskErrors.NOT_DONE.code]: LATE.notDone,
    [TaskErrors.NOTHING_CHANGED.code]: 'Отчёт уже такой.',
  },
  /** Ставишь новую. */
  give: {
    ...UNAVAILABLE,
    [TaskErrors.ID_TAKEN.code]: 'Эта задача уже поставлена.',
    [TaskErrors.PERSON_NOT_HERE.code]:
      'Кто-то из отмеченных здесь больше не состоит.',
    [PolisErrors.OWNER_APP_OTHER.code]:
      'Здесь задачи ставят в другом приложении.',
    [PolisErrors.CLOSED.code]:
      'Здесь уже всё закрыто: новую задачу не поставить.',
    [PolisErrors.NOT_FOUND.code]: 'Этого места больше нет.',
    [CoreErrors.ACCESS_DENIED.code]:
      'Ты здесь больше не состоишь, поставить задачу не выйдет.',
  },
} as const;
