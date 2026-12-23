import { actionInput, PersonVo } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { GetPeopleUcDef } from '../../../users/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import {
  ProjectFields,
  ProjectState,
  StageFields,
  StageState,
} from '../project.state';
import { wordsVo } from '../project-texts';

const SubmissionVo = v.object({
  by: v.pipe(PersonVo, v.description('Кто сдал')),
  at: F.timestamp('сдачи'),
  ready: wordsVo(StageFields.ready, 'Что готово'),
  where: wordsVo(StageFields.where, 'Где посмотреть'),
});

const AcceptanceVo = v.object({
  by: v.pipe(PersonVo, v.description('Кто принял')),
  at: F.timestamp('приёмки'),
  words: wordsVo(StageFields.words, 'Слова приёмки'),
  basis: F.picklist(
    ['customer', 'own'],
    'Со слов заказчика или своими; что слова заказчика, заявил принявший',
  ),
  customer: StageFields.acceptedFor,
});

/** Что обещает стадия: и та, что в плане, и ушедшая. */
const promise = {
  stage: StageFields.stage,
  name: StageFields.name,
  result: StageFields.result,
  check: StageFields.check,
  due: StageFields.due,
  firstDue: v.pipe(
    StageFields.due,
    v.description(
      'Первый названный срок, у части — от разделённой; остаётся, даже когда срок сняли; нет — срок не называли',
    ),
  ),
  changedAt: v.pipe(
    v.optional(F.timestamp('последней правки текста')),
    v.description(
      'Когда правили имя, обещанное или проверку; нет — не правили',
    ),
  ),
  splitFrom: StageFields.splitFrom,
};

const StageVo = v.object({
  ...promise,
  state: StageState,
  submission: v.pipe(
    v.optional(SubmissionVo),
    v.description(
      'Кто сдал, когда и что; нет — не сдана или возвращена: прежняя сдача и замечание — в истории',
    ),
  ),
  acceptance: v.pipe(
    v.optional(AcceptanceVo),
    v.description('Кто принял, когда и с какими словами; нет — не принята'),
  ),
});

const DroppedVo = v.object({
  ...promise,
  state: F.picklist(['removed', 'split'], 'Убрана или разделена на части'),
  by: v.pipe(PersonVo, v.description('Кто убрал или разделил')),
  at: F.timestamp('ухода из плана'),
  reason: wordsVo(StageFields.reason, 'Причина'),
});

/** Открыто всем, и гостю: ход проектов не скрывается. */
export const GetProjectUcDef = UseCaseDef.define({
  name: 'getProject',
  label: 'Проект',
  description:
    'Проект сейчас: результат, кто ведёт, заказчик, срок, стадии по порядку и сколько из них принято; рядом — сколько стадий добавили после начала, убрали и разделили и сколько раз переносили срок. Сдана и принята — разное: принимает руководитель. Процента готовности нет. Прошёл ли срок, решает клиент: день у каждого свой.',
  type: 'query',
  aggregate: ProjectArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  calls: [GetPolisUcDef, GetPeopleUcDef],
  input: actionInput({ projectId: ProjectState.entries.uuid }),
  output: v.object({
    projectId: ProjectState.entries.uuid,
    polis: v.pipe(
      v.object({
        polisId: ProjectState.entries.polisId,
        name: F.string('Имя компании'),
      }),
      v.description('Компания, чей это проект'),
    ),
    name: ProjectFields.name,
    result: ProjectFields.result,
    since: F.timestamp('заведения проекта'),
    customer: ProjectFields.customer,
    manager: v.pipe(PersonVo, v.description('Ведущий проекта')),
    managerLeft: F.boolean(
      'Ведущий вышел из компании: менять проект он уже не может',
    ),
    due: ProjectFields.due,
    progress: v.pipe(
      v.object({
        accepted: F.int('Сколько стадий принято'),
        total: F.int('Сколько стадий в плане'),
        submitted: F.int('Сколько сдано и ждёт приёмки'),
        started: F.int('Сколько идёт'),
        addedAfterStart: F.int(
          'Сколько стадий добавили после начала первой, считая убранные; части разделённых не в счёт',
        ),
        removed: F.int('Сколько стадий убрали из плана'),
        split: F.int('Сколько стадий разделили на части'),
        dueMoves: F.int(
          'Сколько раз переносили или снимали срок у всех стадий, и у ушедших; назвать впервые — не перенос',
        ),
      }),
      v.description('Счёт стадий: принято из скольких — и перемен плана'),
    ),
    lastMoveAt: v.pipe(
      v.optional(F.timestamp('последнего хода')),
      v.description(
        'Когда последний раз начали, сдали, вернули или приняли стадию; нет — хода не было. Правка плана не в счёт, работу внутри стадии не показывает',
      ),
    ),
    lastAcceptedAt: v.pipe(
      v.optional(F.timestamp('последней приёмки')),
      v.description('Когда последний раз приняли стадию; нет — не принимали'),
    ),
    stages: v.pipe(
      v.array(StageVo),
      v.description('Стадии в том порядке, в котором их делают'),
    ),
    dropped: v.pipe(
      v.array(DroppedVo),
      v.description(
        'Убранные и разделённые стадии в том порядке, в котором они ушли из плана',
      ),
    ),
  }),
  errors: [ProjectErrors.NOT_FOUND, PolisErrors.NOT_FOUND],
});
