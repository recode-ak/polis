import { PolisErrors } from '@polis/domain/polis/contract';
import { ProjectErrors, TaskErrors } from '@polis/domain/projects/contract';
import { CoreErrors, type DomainError } from 'dmg-core';
import { UnreadErrors } from './unread';

const GONE = 'Такой задачи нет.';

/** Решение не прошло: экран поручения говорит это над свежей задачей. */
export const LATE = {
  /** И чтению, и отправке: прошла ли она, неизвестно, повтор безвреден. */
  unavailable: 'Ответ не пришёл. Попробуй ещё раз.',
  /** Над карточкой; не перечиталась и она — рядом встанет `unavailable`. */
  lost: 'Прошло ли действие, неизвестно. Проверь, прежде чем повторить.',
  /** Не «записана»: при изменённом тексте она может ещё идти. */
  recorded: 'Прошлая отправка уже принята.',
  running: 'Прошлая отправка ещё идёт. Проверь чуть позже, записалась ли.',
  closed: 'Задачу уже закрыли.',
  taken: 'Задачу уже делают.',
  declined: 'От этой задачи уже был отказ.',
  elsewhere: 'Эту задачу ведут в другом приложении.',
  ofApp: 'Эту задачу закроет само приложение.',
  /** На экране не бывает: агент ходит мимо него. */
  byPerson: 'Это делает человек, а не агент.',
  notYours:
    'Тебе её уже не изменить: задачу передали другим или ты там больше не состоишь.',
  notDone: 'У этой задачи отчёта нет.',
  same: 'Отчёт уже такой.',
} as const;

/** polis не ответил: платформа сама добавит «Повторить» и «В начало». */
const UNAVAILABLE = {
  [CoreErrors.SERVICE_UNAVAILABLE.code]: LATE.unavailable,
};

/**
 * Отказ, которого приложение не знает. У действий слов нет: «не открывается»
 * после «Выполнено» было бы неправдой.
 */
const unread = (said: string) => ({ [CoreErrors.SERVICE_REFUSED.code]: said });

const NO_TASK = {
  [TaskErrors.NOT_FOUND.code]: GONE,
  [PolisErrors.NOT_FOUND.code]: GONE,
};

/**
 * Ключ отправки занят первой попыткой с тем же текстом, и она ещё идёт. Иначе
 * человек изменил текст, а первая записана или вот-вот запишется.
 */
export const stillRunning = ({ code, payload }: DomainError): boolean =>
  code === CoreErrors.REQUEST_CONFLICT.code &&
  CoreErrors.REQUEST_CONFLICT.restore(payload)?.payload.reason ===
    'in_progress';

/**
 * Что сказать человеку на отказ polis: код — слова. Один и тот же отказ в
 * разных местах значит разное, поэтому таблиц четыре.
 */
export const TaskRefusals = {
  /** Читаешь список. */
  read: {
    ...UNAVAILABLE,
    ...unread('Список сейчас не открывается. Попробуй позже.'),
  },
  /** Открываешь поручение: для экрана, который только читает. */
  open: {
    ...UNAVAILABLE,
    ...NO_TASK,
    ...unread(UnreadErrors.TASK_UNREAD.label),
  },
  /**
   * Решаешь: взять, выполнить, отказаться, отменить;
   * говоришь, что сделано, или стираешь.
   */
  decide: {
    ...UNAVAILABLE,
    ...NO_TASK,
    [TaskErrors.CLOSED.code]: LATE.closed,
    [TaskErrors.TAKEN.code]: LATE.taken,
    [TaskErrors.ALREADY_DECLINED.code]: LATE.declined,
    [PolisErrors.OWNER_APP_OTHER.code]: LATE.elsewhere,
    [TaskErrors.OF_APP.code]: LATE.ofApp,
    [ProjectErrors.BY_PERSON_ONLY.code]: LATE.byPerson,
    [CoreErrors.ACCESS_DENIED.code]: LATE.notYours,
    [TaskErrors.NOT_DONE.code]: LATE.notDone,
    [TaskErrors.NOTHING_CHANGED.code]: LATE.same,
  },
  /** Ставишь новую. */
  give: {
    ...UNAVAILABLE,
    [TaskErrors.ID_TAKEN.code]: 'Эта задача уже поставлена.',
    [TaskErrors.PEOPLE_ABSENT.code]: 'Отметь, кому поручить.',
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
