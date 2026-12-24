import { actionInput, PersonVo } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import {
  AcceptanceBasis,
  ProjectFields,
  ProjectState,
  StageFields,
  StageState,
} from '../project.state';
import { ProjectSummaryFields } from '../project-summary';
import { wordsVo } from '../project-texts';

const RepoVo = v.object({
  repo: ProjectFields.repo,
  by: v.pipe(PersonVo, v.description('Кто подключил')),
  at: F.timestamp('подключения'),
});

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
  basis: v.pipe(
    AcceptanceBasis,
    v.description(
      'Со слов заказчика или своими: так сказал принявший, система слов не проверяет',
    ),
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

const StartVo = v.object({
  by: v.pipe(PersonVo, v.description('Кто начал')),
  at: F.timestamp('начала'),
});

const ReturnVo = v.object({
  times: F.int('Сколько раз возвращали'),
  by: v.pipe(PersonVo, v.description('Кто вернул')),
  at: F.timestamp('возврата'),
  words: wordsVo(StageFields.remark, 'Что доделать'),
});

/** Кто начал и что вернули: и у той, что в плане, и у ушедшей. */
const path = {
  started: v.pipe(
    v.optional(StartVo),
    v.description(
      'Кто и когда начал стадию; нет — не начинали. Возврат этого дня не меняет',
    ),
  ),
  returned: v.pipe(
    v.optional(ReturnVo),
    v.description(
      'Последний возврат: кто, когда и что доделать; times — сколько раз возвращали. Остаётся и после новой сдачи и приёмки; нет — не возвращали',
    ),
  ),
};

const StageVo = v.object({
  ...promise,
  ...path,
  state: StageState,
  submission: v.pipe(
    v.optional(SubmissionVo),
    v.description(
      'Кто сдал, когда и что; нет — не сдана или возвращена: прежняя сдача — в истории',
    ),
  ),
  acceptance: v.pipe(
    v.optional(AcceptanceVo),
    v.description('Кто принял, когда и с какими словами; нет — не принята'),
  ),
});

const DroppedVo = v.object({
  ...promise,
  ...path,
  state: F.picklist(['removed', 'split'], 'Убрана или разделена на части'),
  by: v.pipe(PersonVo, v.description('Кто убрал или разделил')),
  at: F.timestamp('ухода из плана'),
  reason: wordsVo(StageFields.reason, 'Причина'),
});

/** Открыто всем, и гостю: ход проектов не скрывается. */
const GET_PROJECT = {
  name: 'getProject',
  label: 'Проект',
  description:
    'Проект сейчас: результат, кто ведёт, заказчик, срок, репозитории, открыт или чем закончен, стадии по порядку и сколько из них принято; рядом — сколько стадий добавили после начала, убрали и разделили и сколько раз переносили сроки стадий и самого проекта. Сдана и принята — разное: принимает руководитель. Процента готовности нет. Прошёл ли срок, решает клиент: день у каждого свой.',
  type: 'query',
  aggregate: ProjectArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({ projectId: ProjectState.entries.uuid }),
  output: v.object({
    ...ProjectSummaryFields,
    polis: v.pipe(
      v.object({
        polisId: ProjectState.entries.polisId,
        name: F.string('Имя компании'),
      }),
      v.description('Компания, чей это проект'),
    ),
    result: ProjectFields.result,
    resultChangedAt: v.pipe(
      v.optional(F.timestamp('последней правки результата')),
      v.description(
        'Когда последний раз правили результат; нет — он тот же, что при заведении',
      ),
    ),
    since: F.timestamp('заведения проекта'),
    repos: v.pipe(
      v.array(RepoVo),
      v.description(
        'Репозитории в порядке подключения; у закрытого — те, что были в день закрытия: они уже свободны',
      ),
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
} as const;

export const GetProjectUcDef = UseCaseDef.define({
  ...GET_PROJECT,
  visible: true,
  calls: [GetPolisUcDef, GetUsersByIdsUcDef],
});

/**
 * Та же операция в договоре для других приложений: соседей он не знает. С
 * экрана — по просьбе: видимую, которую никто не зовёт, красит UI-11.
 */
export const ExternalGetProjectUcDef = UseCaseDef.define(GET_PROJECT);
