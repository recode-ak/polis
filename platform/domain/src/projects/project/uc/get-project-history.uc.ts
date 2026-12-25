import { actionInput, PersonVo } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import {
  ProjectRecords,
  ProjectState,
  StageFields,
  WordsFields,
} from '../project.state';
import { wordsVo } from '../project-texts';

const by = v.pipe(PersonVo, v.description('Кто записал'));

const reason = wordsVo(StageFields.reason, 'Причина');

/** У правок проекта, стадии и срока её может не быть. */
const changeReason = v.pipe(
  v.optional(reason),
  v.description('Причина; нет — причину не назвали'),
);

const was = <E extends v.ObjectEntries>(entries: E) =>
  v.pipe(v.object(entries), v.description('Что было до этой записи'));

const { managerId: _, ...created } = ProjectRecords.created.entries;
const { managerId: __, ...assigned } = ProjectRecords.managerAssigned.entries;
const project = ProjectRecords.changed.entries;
const changed = ProjectRecords.stageChanged.entries;

/** Запись каждого вида — со своими полями. */
const HistoryRecordVo = v.variant('kind', [
  v.object({
    ...created,
    by,
    manager: v.pipe(PersonVo, v.description('Кого поставили вести проект')),
  }),
  v.object({
    ...project,
    by,
    reason: changeReason,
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
  v.object({
    ...assigned,
    by,
    manager: v.pipe(PersonVo, v.description('Кто теперь ведёт проект')),
    reason,
    was: was({
      manager: v.pipe(PersonVo, v.description('Кто вёл проект раньше')),
    }),
  }),
  v.object({ ...ProjectRecords.stageAdded.entries, by }),
  v.object({
    ...changed,
    by,
    reason: changeReason,
    was: was({
      name: v.pipe(
        changed.name,
        v.description('Прежнее имя; нет — имя не меняли'),
      ),
      result: v.pipe(
        changed.result,
        v.description('Что обещали раньше; нет — не меняли'),
      ),
      check: v.pipe(
        changed.check,
        v.description('Как хотели проверить раньше; нет — не меняли'),
      ),
    }),
  }),
  v.object({
    ...ProjectRecords.stageDueMoved.entries,
    by,
    due: v.pipe(StageFields.due, v.description('Новый срок; нет — срок сняли')),
    reason: changeReason,
    was: was({
      due: v.pipe(
        StageFields.due,
        v.description('Прежний срок; нет — не был назван'),
      ),
    }),
  }),
  v.object({ ...ProjectRecords.stageSplit.entries, by, reason }),
  v.object({ ...ProjectRecords.stageRemoved.entries, by, reason }),
  v.object({ ...ProjectRecords.stageStarted.entries, by }),
  v.object({
    ...ProjectRecords.stageSubmitted.entries,
    by,
    ready: wordsVo(StageFields.ready, 'Что готово'),
    where: wordsVo(StageFields.where, 'Где посмотреть'),
  }),
  v.object({
    ...ProjectRecords.stageAccepted.entries,
    by,
    words: wordsVo(StageFields.words, 'Слова приёмки'),
  }),
  v.object({
    ...ProjectRecords.stageReturned.entries,
    by,
    words: wordsVo(StageFields.remark, 'Что доделать'),
  }),
  v.object({ ...ProjectRecords.completed.entries, by }),
  v.object({ ...ProjectRecords.stopped.entries, by, reason }),
  v.object({
    ...ProjectRecords.wordsCorrected.entries,
    by,
    was: was({
      text: v.pipe(WordsFields.text, v.description('Прежние слова')),
    }),
  }),
]);

/** Открыто всем, и гостю: историю видят все и всегда. */
const GET_PROJECT_HISTORY = {
  name: 'getProjectHistory',
  label: 'История проекта',
  description:
    'Записи проекта по порядку: что, когда, кто записал и какими словами; у перемены — и что было до неё. Назван миг — только записи с него: «что изменилось с прошлого раза». Когда начался день, знает клиент. Слова показаны нынешние, прежние — рядом. Срок стадии без причины — его назвали впервые: перенести или снять без неё нельзя. Стадия названа номером: имя — в проекте, у ушедшей из плана — тоже.',
  type: 'query',
  aggregate: ProjectArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    since: v.pipe(
      v.optional(F.timestamp('начала')),
      v.description('С какого мига, включая его; нет — вся история'),
    ),
  }),
  output: v.object({
    records: v.pipe(
      v.array(HistoryRecordVo),
      v.description('Записи по порядку; номера — из полной истории'),
    ),
  }),
  errors: [ProjectErrors.NOT_FOUND],
  visible: true,
} as const;

export const GetProjectHistoryUcDef = UseCaseDef.define({
  ...GET_PROJECT_HISTORY,
  calls: [GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalGetProjectHistoryUcDef =
  UseCaseDef.define(GET_PROJECT_HISTORY);
