import { RecordFields } from '@polis/kernel';
import { EventDef } from 'dmg-core';
import * as v from 'valibot';
import { DecisionFields, StageFields } from './project.state';

/** Что было до перемены. */
const was = <E extends v.ObjectEntries>(entries: E) =>
  v.pipe(v.object(entries), v.description('Что было до этой записи'));

const AboutStageFields = { ...RecordFields, stage: StageFields.stage };

/**
 * Записи истории о прежних стадиях. Стадий больше нет, и публиковать их
 * некому, поэтому среди событий проекта их тоже нет, — но в файле они лежат, и
 * «История» читает их всегда.
 */
export const PastStagesEvents = EventDef.define('projects.project', {
  stageAdded: {
    label: 'Стадия добавлена',
    description:
      'В плане новая стадия. Часть разделённой называет, из какой она выделена.',
    payload: v.object({
      ...AboutStageFields,
      name: StageFields.name,
      result: StageFields.result,
      check: StageFields.check,
      due: StageFields.due,
      before: StageFields.before,
      splitFrom: StageFields.splitFrom,
    }),
  },
  stageChanged: {
    label: 'Стадия изменена',
    description:
      'У стадии новое имя, обещанное или способ проверки; названо только то, что изменилось.',
    payload: v.object({
      ...AboutStageFields,
      name: StageFields.newName,
      result: StageFields.newResult,
      check: StageFields.newCheck,
      reason: StageFields.changeReason,
      was: was({
        name: v.pipe(
          StageFields.newName,
          v.description('Прежнее имя; нет — имя не меняли'),
        ),
        result: v.pipe(
          StageFields.newResult,
          v.description('Что обещали раньше; нет — не меняли'),
        ),
        check: v.pipe(
          StageFields.newCheck,
          v.description('Как хотели проверить раньше; нет — не меняли'),
        ),
      }),
    }),
  },
  stageDueMoved: {
    label: 'Срок стадии изменён',
    description: 'Срок стадии назвали, перенесли или сняли.',
    payload: v.object({
      ...AboutStageFields,
      due: StageFields.newDue,
      reason: StageFields.dueReason,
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
    payload: v.object({ ...AboutStageFields, reason: StageFields.reason }),
  },
  stageRemoved: {
    label: 'Стадия убрана',
    description: 'Стадия ушла из плана; номер её другой не достаётся.',
    payload: v.object({ ...AboutStageFields, reason: StageFields.reason }),
  },
  stageStarted: {
    label: 'Стадия начата',
    description: 'Стадию взяли в работу; идти могут несколько сразу.',
    payload: v.object(AboutStageFields),
  },
  stageSubmitted: {
    label: 'Стадия сдана',
    description: 'Стадия готова, по мнению сдавшего, и ждёт приёмки.',
    payload: v.object({
      ...AboutStageFields,
      ready: StageFields.ready,
      where: StageFields.where,
    }),
  },
  stageAccepted: {
    label: 'Стадия принята',
    description:
      'Сданную стадию принял названный принимающий, а не назван — организатор управляющего полиса. Приёмка не откатывается: второй раз о той же стадии события не будет.',
    payload: v.object({
      ...AboutStageFields,
      words: StageFields.words,
      ...DecisionFields,
    }),
  },
  stageReturned: {
    label: 'Стадия возвращена',
    description: 'Сдача не годится: стадия снова идёт.',
    payload: v.object({
      ...AboutStageFields,
      words: StageFields.remark,
      ...DecisionFields,
    }),
  },
});
