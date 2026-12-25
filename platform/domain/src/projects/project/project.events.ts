import { EventDef, F } from 'dmg-core';
import * as v from 'valibot';
import { ProjectRecords, StageFields, WordsFields } from './project.state';

/** Что было до перемены. */
const was = <E extends v.ObjectEntries>(entries: E) =>
  v.pipe(v.object(entries), v.description('Что было до этой записи'));

const project = ProjectRecords.changed.entries;
const stage = ProjectRecords.stageChanged.entries;

/**
 * Каждая запись истории — событие с её содержанием; имя — вид записи. Слова в
 * нём первые: их исправление — своё событие.
 */
export const ProjectEvents = EventDef.define('projects.project', {
  created: {
    label: 'Проект заведён',
    description:
      'Организатор компании завёл проект и назвал, кто его ведёт. Стадий в нём ещё нет.',
    payload: v.omit(ProjectRecords.created, ['kind']),
  },
  changed: {
    label: 'Проект изменён',
    description:
      'У проекта новое имя, результат, заказчик или срок; названо только то, что изменилось.',
    payload: v.object({
      ...v.omit(ProjectRecords.changed, ['kind']).entries,
      was: was({
        name: v.pipe(
          project.name,
          v.description('Прежнее имя; нет — имя не меняли'),
        ),
        result: v.pipe(
          project.result,
          v.description('Прежний результат; нет — не меняли'),
        ),
        customer: v.pipe(
          project.customer,
          v.description(
            'Прежний заказчик; null — проект был для себя; нет — не меняли',
          ),
        ),
        due: v.pipe(
          project.due,
          v.description('Прежний срок; null — не был назван; нет — не меняли'),
        ),
      }),
    }),
  },
  managerAssigned: {
    label: 'Сменён руководитель проекта',
    description: 'Проект ведёт другой член компании.',
    payload: v.object({
      ...v.omit(ProjectRecords.managerAssigned, ['kind']).entries,
      was: was({ managerId: F.uuid('прежнего руководителя проекта') }),
    }),
  },
  stageAdded: {
    label: 'Стадия добавлена',
    description:
      'В плане новая стадия. Часть разделённой называет, из какой она выделена.',
    payload: v.omit(ProjectRecords.stageAdded, ['kind']),
  },
  stageChanged: {
    label: 'Стадия изменена',
    description:
      'У стадии новое имя, обещанное или способ проверки; названо только то, что изменилось.',
    payload: v.object({
      ...v.omit(ProjectRecords.stageChanged, ['kind']).entries,
      was: was({
        name: v.pipe(
          stage.name,
          v.description('Прежнее имя; нет — имя не меняли'),
        ),
        result: v.pipe(
          stage.result,
          v.description('Что обещали раньше; нет — не меняли'),
        ),
        check: v.pipe(
          stage.check,
          v.description('Как хотели проверить раньше; нет — не меняли'),
        ),
      }),
    }),
  },
  stageDueMoved: {
    label: 'Срок стадии изменён',
    description: 'Срок стадии назвали, перенесли или сняли.',
    payload: v.object({
      ...v.omit(ProjectRecords.stageDueMoved, ['kind']).entries,
      was: was({
        due: v.pipe(
          StageFields.newDue,
          v.description('Прежний срок; null — не был назван'),
        ),
      }),
    }),
  },
  stageSplit: {
    label: 'Стадия разделена',
    description:
      'Стадия ушла из плана; её части — следом, событиями о новых стадиях.',
    payload: v.omit(ProjectRecords.stageSplit, ['kind']),
  },
  stageRemoved: {
    label: 'Стадия убрана',
    description: 'Стадия ушла из плана; номер её другой не достаётся.',
    payload: v.omit(ProjectRecords.stageRemoved, ['kind']),
  },
  stageStarted: {
    label: 'Стадия начата',
    description: 'Стадию взяли в работу; идти могут несколько сразу.',
    payload: v.omit(ProjectRecords.stageStarted, ['kind']),
  },
  stageSubmitted: {
    label: 'Стадия сдана',
    description: 'Стадия готова, по мнению сдавшего, и ждёт приёмки.',
    payload: v.omit(ProjectRecords.stageSubmitted, ['kind']),
  },
  stageAccepted: {
    label: 'Стадия принята',
    description:
      'Организатор компании принял сданную стадию. Приёмка не откатывается: второй раз о той же стадии события не будет.',
    payload: v.omit(ProjectRecords.stageAccepted, ['kind']),
  },
  stageReturned: {
    label: 'Стадия возвращена',
    description: 'Сдача не годится: стадия снова идёт.',
    payload: v.omit(ProjectRecords.stageReturned, ['kind']),
  },
  completed: {
    label: 'Проект выполнен',
    description:
      'Организатор компании закрыл проект: приняты все стадии плана. Закрытый не открывается.',
    payload: v.omit(ProjectRecords.completed, ['kind']),
  },
  stopped: {
    label: 'Проект остановлен',
    description:
      'Организатор компании остановил проект и сказал почему. Закрытый не открывается.',
    payload: v.omit(ProjectRecords.stopped, ['kind']),
  },
  wordsCorrected: {
    label: 'Слова исправлены',
    description:
      'Автор записи исправил свои слова; сама запись не меняется. Бывает и у закрытого проекта.',
    payload: v.object({
      ...v.omit(ProjectRecords.wordsCorrected, ['kind']).entries,
      was: was({
        text: v.pipe(
          WordsFields.text,
          v.description('Слова до этого исправления'),
        ),
      }),
    }),
  },
});
