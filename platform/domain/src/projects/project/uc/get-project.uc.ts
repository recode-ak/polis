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

/** Слова записи: объект, а не строка, — рядом встанут прежние редакции. */
const words = (text: typeof StageFields.words, label: string) =>
  v.pipe(
    v.object({ text, at: F.timestamp('этих слов') }),
    v.description(label),
  );

const SubmissionVo = v.object({
  by: v.pipe(PersonVo, v.description('Кто сдал')),
  at: F.timestamp('сдачи'),
  ready: words(StageFields.ready, 'Что готово'),
  where: words(StageFields.where, 'Где посмотреть'),
});

const AcceptanceVo = v.object({
  by: v.pipe(PersonVo, v.description('Кто принял')),
  at: F.timestamp('приёмки'),
  words: words(StageFields.words, 'Слова приёмки'),
  basis: F.picklist(
    ['customer', 'own'],
    'Со слов заказчика или своими; что слова заказчика, заявил принявший',
  ),
  customer: StageFields.acceptedFor,
});

const StageVo = v.object({
  stage: StageFields.stage,
  name: StageFields.name,
  result: StageFields.result,
  check: StageFields.check,
  state: StageState,
  due: StageFields.due,
  submission: v.pipe(
    v.optional(SubmissionVo),
    v.description('Кто сдал, когда и что; нет — ещё не сдавали'),
  ),
  acceptance: v.pipe(
    v.optional(AcceptanceVo),
    v.description('Кто принял, когда и с какими словами; нет — не принята'),
  ),
});

/** Открыто всем, и гостю: ход проектов не скрывается. */
export const GetProjectUcDef = UseCaseDef.define({
  name: 'getProject',
  label: 'Проект',
  description:
    'Проект сейчас: результат, кто ведёт, заказчик, срок, стадии по порядку и сколько из них принято. Сдана и принята — разное: принимает руководитель. Процента готовности нет. Прошёл ли срок, решает клиент: день у каждого свой.',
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
      }),
      v.description('Счёт стадий: принято из скольких'),
    ),
    lastMoveAt: v.pipe(
      v.optional(F.timestamp('последнего хода')),
      v.description(
        'Когда последний раз начали, сдали или приняли стадию; нет — хода не было. Правка плана не в счёт, работу внутри стадии не показывает',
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
  }),
  errors: [ProjectErrors.NOT_FOUND, PolisErrors.NOT_FOUND],
});
