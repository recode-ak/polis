import { ProcessDef } from 'dmg-core';
import {
  AcceptSessionPartUcDef,
  ParseQuietSessionsJobDef,
} from '../artifacts/contract';
import { HideWorkUcDef, RecordWorkJobDef } from '../labor/contract';

/**
 * Путь одной работы. Вне процесса — чтения, подтверждение записи и стирание
 * слов: человека они никуда не ведут.
 */
export const WorkRecordProcessDef = ProcessDef.define({
  name: 'work-record',
  label: 'Учёт работы',
  description:
    'От разговора с агентом до записи, которую видят все. Человек ничего не пишет: сессию отдаёт программа на его машине, разбирает и записывает система. Одна сессия в двух проектах идёт двумя путями.',
  actors: { author: 'Тот, кто работает с агентом' },
  outcomes: {
    outside: 'Работа вне проектов polis: слов не осталось',
    recorded: 'Записана и видна всем',
    hidden: 'Скрыта автором',
  },
  stages: {
    running: {
      label: 'Идёт',
      description:
        'Человек работает с агентом как обычно; части сессии приходят сами, их слова очищены и разложены по проектам.',
      who: ['author'],
      operations: [AcceptSessionPartUcDef],
      next: [
        {
          when: 'затихла на 15 минут или тянется дольше четырёх часов',
          to: 'waiting',
        },
        { when: 'проектов polis не касалась', outcome: 'outside' },
      ],
    },
    waiting: {
      label: 'Ждёт разбора',
      description:
        'Модель говорит простыми словами, что сделано, и это становится записью. Модель не ответила — работа ждёт, её видно в сводке.',
      who: ['author'],
      operations: [ParseQuietSessionsJobDef, RecordWorkJobDef],
      next: [{ when: 'записана', to: 'visible' }],
    },
    visible: {
      label: 'Записана',
      description:
        'Запись видят все. Автор может скрыть её: слова стираются, время и след остаются.',
      who: ['author'],
      operations: [HideWorkUcDef],
      next: [
        { when: 'осталась как есть', outcome: 'recorded' },
        { when: 'автор скрыл', outcome: 'hidden' },
      ],
    },
  },
});
