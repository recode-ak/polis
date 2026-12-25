import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';
import {
  ProjectFields,
  ProjectStanding,
  StageFields,
  StageState,
  WordsFields,
} from './project.state';

export const ProjectErrors = ErrorDef.define('PROJECT', {
  NOT_FOUND: {
    kind: 'not_found',
    label: 'Проекта нет',
    description: 'Проекта с таким идентификатором нет.',
    payload: v.object({ projectId: F.uuid('проекта') }),
  },
  CLOSED: {
    kind: 'conflict',
    label: 'Проект закрыт',
    description:
      'Проект выполнен или остановлен: он больше не меняется, исправить можно только слова записей. Открыть снова нельзя, новое дело — новый проект.',
    payload: v.object({ state: ProjectStanding }),
  },
  STAGES_NOT_ACCEPTED: {
    kind: 'conflict',
    label: 'Приняты не все стадии',
    description:
      'Выполнен тот проект, где есть хоть одна стадия и приняты все. Остановить можно и так, с причиной.',
    payload: v.object({
      accepted: F.int('Сколько стадий принято'),
      total: F.int('Сколько стадий в плане'),
    }),
  },
  NAME_TAKEN: {
    kind: 'conflict',
    label: 'Имя занято',
    description:
      'Имя стоит или стояло у другого проекта этой компании, и у закрытого; при передаче — той, куда передают. Регистр и лишние пробелы не в счёт.',
    payload: v.object({ name: ProjectFields.name }),
  },
  MANAGER_NOT_MEMBER: {
    kind: 'conflict',
    label: 'Вести проект может только член компании',
    description:
      'Человек, который должен вести проект, сейчас не член этой компании; при передаче — той, куда передают.',
    payload: v.object({ managerId: ProjectFields.managerId }),
  },
  STAGE_NOT_FOUND: {
    kind: 'not_found',
    label: 'Стадии нет',
    description:
      'В плане проекта нет стадии с таким номером: её не добавляли, убрали или разделили.',
    payload: v.object({ stage: StageFields.stage }),
  },
  STAGE_WRONG_STATE: {
    kind: 'conflict',
    label: 'Стадия не в том состоянии',
    description:
      'Начинают ту, что дальше, сдают ту, что идёт, принимают и возвращают сданную; меняют, переносят, делят и убирают, пока стадия не сдана. Принятая не возвращается: доделка — новая стадия.',
    payload: v.object({ stage: StageFields.stage, state: StageState }),
  },
  CUSTOMER_ABSENT: {
    kind: 'conflict',
    label: 'У проекта нет заказчика',
    description:
      'Проект для себя: со слов заказчика стадию не принять. Принять можно своими, или сначала назвать заказчика.',
  },
  RECORD_NOT_FOUND: {
    kind: 'not_found',
    label: 'Записи нет',
    description: 'В истории проекта нет записи с таким номером.',
    payload: v.object({ record: WordsFields.record }),
  },
  WORDS_ABSENT: {
    kind: 'conflict',
    label: 'У этой записи нет таких слов',
    description:
      'Исправлять нечего: причина есть у смены руководителя проекта, остановки, деления и удаления стадии, а у правки проекта, стадии и срока — если её назвали: позже не добавить; «что готово» и «где посмотреть» — у сдачи, слова — у приёмки и возврата. Исправление исправляют в той же записи, что и в первый раз.',
    payload: v.object({
      record: WordsFields.record,
      field: WordsFields.field,
    }),
  },
  REASON_REQUIRED: {
    kind: 'conflict',
    label: 'Нужна причина',
    description:
      'Перенести или снять срок можно только с причиной, назвать снова снятый — тоже. Ничего из этой правки не записано. Назвать срок впервые можно и без неё.',
  },
  NOTHING_CHANGED: {
    kind: 'conflict',
    label: 'Ничего не меняется',
    description:
      'Названное буква в букву совпадает с нынешним, или менять нечего: записи не появилось.',
  },
});
