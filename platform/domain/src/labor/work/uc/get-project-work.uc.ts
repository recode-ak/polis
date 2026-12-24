import { actionInput, PersonVo } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetLiveWorkUcDef } from '../../../artifacts/contract';
import { PolisErrors } from '../../../polis/contract';
import { GetProjectUcDef, ProjectErrors } from '../../../projects/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { WorkArDef } from '../work.ar';
import { WorkState, WorkWords } from '../work.state';
import { PeriodFields, WorkSummaryFields, workStage } from '../work-fields';
import { TimeVo } from '../work-time';

const live = GetLiveWorkUcDef.output.entries;

const TopicVo = v.object({
  topic: WorkWords.topic,
  blocker: v.pipe(
    WorkWords.blocker,
    v.description(
      'Что мешает, словами последней записи темы. Нет — в ней о помехе не говорили',
    ),
  ),
  works: v.pipe(
    v.array(
      v.object({
        workId: WorkSummaryFields.workId,
        endedAt: WorkSummaryFields.endedAt,
        phrase: WorkWords.phrase,
        stage: workStage,
      }),
    ),
    v.description('Записи темы, новые сверху; подробности — в самой записи'),
  ),
});

const HiddenVo = v.object({
  works: F.int('Сколько записей скрыто'),
  time: v.pipe(TimeVo, v.description('Сколько времени в них')),
});

/** Открыто всем, и гостю: ход проектов не скрывается. */
const GET_PROJECT_WORK = {
  name: 'getProjectWork',
  label: 'Что сделано по проекту',
  description:
    'Сводка проекта за промежуток: что сделано по темам и что мешает, сколько времени ушло у людей и сколько агенты работали сами, кто работал; рядом — идёт ли работа сейчас, когда было последнее движение и чего в сводке ещё нет. Сделанное — со слов сессий, пересказала модель: что принято, сказано в самом проекте. Фраза стоит в том промежутке, где работа кончилась, время — та его часть, что в промежуток попала. Время — по записанной работе; записи, где файлов проекта не касались, в темах не названы, а время их вошло. Часов у имён нет: кто и сколько — в самих записях. Когда начался день, знает клиент.',
  type: 'query',
  aggregate: WorkArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({
    projectId: WorkState.entries.projectId,
    ...PeriodFields,
  }),
  output: v.object({
    running: live.running,
    movedAt: v.pipe(
      v.optional(F.timestamp('последнего движения')),
      v.description(
        'Когда по проекту последний раз работали, и вне промежутка; нет — ещё не работали',
      ),
    ),
    topics: v.pipe(
      v.array(TopicVo),
      v.description(
        'Сделанное по темам, новые сверху; пусто — за промежуток ничего не записано',
      ),
    ),
    time: v.pipe(TimeVo, v.description('Сколько ушло за промежуток')),
    people: v.pipe(
      v.array(PersonVo),
      v.description('Кто работал в промежутке, без часов'),
    ),
    waiting: live.waiting,
    hidden: v.pipe(
      v.optional(HiddenVo),
      v.description(
        'Что из промежутка скрыли авторы: слов нет, а время вошло в общее. Нет — ничего',
      ),
    ),
    late: F.int(
      'Сколько записей этого промежутка появилось или поправлено не раньше его конца: спросившие раньше их не видели. Конец не назван — 0',
    ),
  }),
  errors: [ProjectErrors.NOT_FOUND, PolisErrors.NOT_FOUND],
} as const;

export const GetProjectWorkUcDef = UseCaseDef.define({
  ...GET_PROJECT_WORK,
  visible: true,
  calls: [GetProjectUcDef, GetLiveWorkUcDef, GetUsersByIdsUcDef],
});

/**
 * Та же операция в договоре для других приложений: соседей он не знает. С
 * экрана — по просьбе: видимую, которую никто не зовёт, красит UI-11.
 */
export const ExternalGetProjectWorkUcDef = UseCaseDef.define(GET_PROJECT_WORK);
