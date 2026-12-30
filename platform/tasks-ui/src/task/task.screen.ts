import {
  ExternalListPolisesUcDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
import {
  ExternalCancelTaskUcDef,
  ExternalCompleteTaskUcDef,
  ExternalDeclineTaskUcDef,
  ExternalEraseTaskWordsUcDef,
  ExternalGetTaskUcDef,
  ExternalSayTaskWordsUcDef,
  ExternalTakeTaskUcDef,
  ProjectErrors,
  TaskErrors,
} from '@polis/domain/projects/contract';
import { CoreErrors, F } from 'dmg-core';
import { fieldSkip, ScreenDef } from 'dmg-ui';
import * as v from 'valibot';
import { TaskFactsVo } from '../words/fact';
import {
  SAMPLE_FACTS,
  SAMPLE_IDS,
  SAMPLE_TEXT,
  SAMPLE_WORDS,
} from '../words/sample';
import { LATE } from '../words/task-refusals';
import { MAX_REASON } from '../words/task-words';
import { LEAVE, LEFT } from '../words/texts';

const flag = (about: string) => v.pipe(v.boolean(), v.description(about));

const SEEN = 'Её увидят все, кому видна задача';

/** Поле причины: свои слова вопроса у отказа и у отмены. */
const reason = (label: string, hint = SEEN) =>
  ({
    name: 'reason',
    meaning: { label, hint },
  }) as const;

/** Операция берёт и длиннее; здесь — сколько карточка покажет целиком. */
const WordsField = v.pipe(
  ExternalSayTaskWordsUcDef.input.entries.text,
  v.maxLength(MAX_REASON),
);

const report = (
  hint = 'Напиши итог и, если нужно, как проверить. Отчёт увидит любой, не только команда',
) => ({ label: 'Что сделано', hint }) as const;

/** Одно поручение: что с ним и что с ним может сделать этот человек. */
export const TaskScreenDef = ScreenDef.define({
  name: 'task',
  label: 'Поручение',
  description: 'Что поручено, кому, к какому дню и чем кончилось.',
  params: v.strictObject({ taskId: F.uuid('задачи') }),
  reads: [ExternalGetTaskUcDef, ExternalListPolisesUcDef],
  data: v.object({
    text: v.pipe(v.string(), v.description('Что сделать')),
    state: v.pipe(v.string(), v.description('Состояние словами')),
    facts: TaskFactsVo,
    vacant: flag('Открыта, а делать некому'),
    erased: flag('Слова о сделанном стёрты, новых нет'),
    does: flag('Человек её делает'),
    asked: flag('Человеку предложили, и он не отказался'),
    gave: flag('Человек её поставил, и она открыта'),
    last: flag('Откажется — задача закроется: больше она никому не предложена'),
    closer: flag('Человек закрыл её выполненной'),
    said: flag('Слова о сделанном есть'),
  }),
  actions: {
    take: {
      label: 'Беру',
      description: 'Человек из списка берёт задачу себе.',
      uc: ExternalTakeTaskUcDef,
    },
    complete: {
      label: 'Выполнено',
      description:
        'Исполнитель закрывает задачу сделанной и, если хочет, говорит, что сделал.',
      uc: ExternalCompleteTaskUcDef,
      fields: [
        {
          name: 'words',
          meaning: report(),
          schema: v.optional(WordsField),
          show: [fieldSkip('Без отчёта')],
        },
      ],
      confirm: {
        label: 'Задача выполнена?',
        description: 'Она закроется, открыть её снова нельзя.',
      },
    },
    decline: {
      label: 'Отказаться',
      description: 'Отказывается единственный, и задача закрывается.',
      uc: ExternalDeclineTaskUcDef,
      fields: [
        reason('Причина отказа', `После отказа задача закроется. ${SEEN}`),
      ],
    },
    declineListed: {
      label: 'Отказаться',
      description: 'Отказывается один из списка, задача ждёт остальных.',
      uc: ExternalDeclineTaskUcDef,
      fields: [reason('Причина отказа')],
    },
    cancel: {
      label: 'Отменить',
      description: 'Автор отменяет задачу и говорит почему.',
      uc: ExternalCancelTaskUcDef,
      fields: [reason('Причина отмены')],
    },
    sayWords: {
      label: 'Добавить отчёт',
      description: 'Закрывший говорит, что сделал: не сказал сразу или стёр.',
      uc: ExternalSayTaskWordsUcDef,
      fields: [{ name: 'text', meaning: report(), schema: WordsField }],
    },
    reviseWords: {
      label: 'Исправить отчёт',
      description: 'Закрывший говорит иначе, прежние слова остаются в polis.',
      uc: ExternalSayTaskWordsUcDef,
      fields: [
        {
          name: 'text',
          meaning: report(
            'Пришли отчёт целиком: он заменит прежний, но и прежний можно будет прочесть. Попало личное — сотри отчёт',
          ),
          schema: WordsField,
        },
      ],
    },
    eraseWords: {
      label: 'Стереть отчёт',
      description: 'Закрывший убирает свои слова, и прежние тоже.',
      uc: ExternalEraseTaskWordsUcDef,
      confirm: {
        label: 'Стереть отчёт?',
        description:
          'Текст не вернуть, останется пометка «Отчёт стёрт». Кому сообщение уже пришло, у того текст останется. В собранном итоге дня пересказ останется',
      },
    },
    leave: LEAVE,
  },
  exits: { left: LEFT },
  notes: {
    closed: {
      label: LATE.closed,
      description: 'Кто-то закрыл раньше; экран свежий.',
    },
    taken: {
      label: LATE.taken,
      description: 'Её взяли или поручили раньше; экран свежий.',
    },
    declined: {
      label: LATE.declined,
      description: 'Прошлый отказ прошёл; экран свежий.',
    },
    elsewhere: {
      label: LATE.elsewhere,
      description: 'Полис ведёт другое приложение: отсюда её не изменить.',
    },
    ofApp: {
      label: LATE.ofApp,
      description: 'Задачу открыло приложение: люди её не меняют.',
    },
    byPerson: {
      label: LATE.byPerson,
      description: 'Отказ агенту; с экрана его не бывает.',
    },
    notYours: {
      label: LATE.notYours,
      description: 'Права на действие у человека больше нет.',
    },
    notDone: {
      label: LATE.notDone,
      description: 'Выполненной её закрыл не человек, или она не выполнена.',
    },
    same: {
      label: LATE.same,
      description: 'Прислан тот же текст, или прошлый отчёт прошёл.',
    },
    recorded: {
      label: LATE.recorded,
      description:
        'Ответ потерялся, человек изменил текст; на экране записанный.',
    },
    running: {
      label: LATE.running,
      description: 'Первая попытка с тем же текстом ещё не закончилась.',
    },
    lost: {
      label: LATE.lost,
      description:
        'polis не ответил на действие без полей: прошло ли, неизвестно.',
    },
  },
  // `SERVICE_REFUSED` здесь нет: форма с написанным остаётся, `words/unread.ts`.
  catches: [
    TaskErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    TaskErrors.OF_APP,
    ProjectErrors.BY_PERSON_ONLY,
    TaskErrors.CLOSED,
    TaskErrors.TAKEN,
    TaskErrors.ALREADY_DECLINED,
    PolisErrors.OWNER_APP_OTHER,
    CoreErrors.ACCESS_DENIED,
    TaskErrors.NOT_DONE,
    TaskErrors.NOTHING_CHANGED,
    // Форма закрывается и при `in_progress`: оставить её можно только на весь
    // код, а тогда карточка под изменённым текстом осталась бы прежней.
    CoreErrors.REQUEST_CONFLICT,
    // Прошло ли, неизвестно, но повтор безвреден: написанное остаётся на
    // форме. Действия без полей возвращают на карточку, с заметкой `lost`.
    { error: CoreErrors.SERVICE_UNAVAILABLE, form: true },
  ],
  examples: {
    active: {
      label: 'В работе',
      description: 'Смотрит исполнитель.',
      params: { taskId: SAMPLE_IDS.task },
      data: {
        text: SAMPLE_TEXT,
        state: 'В работе',
        facts: SAMPLE_FACTS,
        vacant: false,
        erased: false,
        does: true,
        asked: false,
        gave: false,
        last: true,
        closer: false,
        said: false,
      },
    },
    vacant: {
      label: 'Делать некому',
      description: 'Все, кому предложили, ушли; смотрит автор.',
      params: { taskId: SAMPLE_IDS.task },
      data: {
        text: SAMPLE_TEXT,
        state: 'Ждёт, кто возьмёт',
        facts: SAMPLE_FACTS,
        vacant: true,
        erased: false,
        does: false,
        asked: false,
        gave: true,
        last: false,
        closer: false,
        said: false,
      },
    },
    done: {
      label: 'Выполнена',
      description: 'Смотрит тот, кто закрыл её с отчётом.',
      params: { taskId: SAMPLE_IDS.task },
      data: {
        text: SAMPLE_TEXT,
        state: 'Выполнена',
        facts: [
          ...SAMPLE_FACTS,
          { label: 'Закрыта', text: '27 дек., ты' },
          { label: 'Сделано', text: SAMPLE_WORDS },
        ],
        vacant: false,
        erased: false,
        does: false,
        asked: false,
        gave: false,
        last: true,
        closer: true,
        said: true,
      },
    },
  },
});
