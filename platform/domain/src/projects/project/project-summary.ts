import { HappenedField, PersonVo, wordsVo } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import {
  ClosingFields,
  ProjectFields,
  ProjectStanding,
  ProjectState,
  StageFields,
} from './project.state';

const ClosingVo = v.object({
  by: v.pipe(
    v.optional(PersonVo),
    v.description('Кто закрыл, человек; нет — закрыло приложение, оно в app'),
  ),
  app: v.pipe(
    v.optional(F.string('Имя приложения')),
    v.description('Какое приложение закрыло само; нет — закрыл человек'),
  ),
  at: F.timestamp('закрытия'),
  reason: v.pipe(
    v.optional(wordsVo(ProjectFields.reason, 'Почему остановили')),
    v.description(
      'Почему остановили, отменили или сменили вид полиса; нет — проект выполнен',
    ),
  ),
  cancelled: ClosingFields.cancelled,
  became: ClosingFields.became,
  words: v.pipe(
    v.optional(wordsVo(ClosingFields.words, 'Что приняли')),
    v.description(
      'Что приняли, закрывая выполненным; нет — не назвали или проект остановлен',
    ),
  ),
  happened: HappenedField,
});

const ProgressVo = v.object({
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
    'Сколько раз переносили или снимали срок у всех стадий, и у ушедших; назвать впервые — не перенос; срок самого проекта — отдельно',
  ),
});

/** Счёт прямых вложенных. */
export const GoalCountVo = v.object({
  accepted: F.int('Сколько принял человек'),
  done: F.int('Сколько выполнило приложение, без приёмки'),
  submitted: F.int('Сколько сдано и ждёт приёмки'),
  started: F.int('Сколько в работе, и возвращённые'),
  total: F.int('Сколько всего, без остановленных'),
  stopped: F.int('Сколько остановлено и отменено: в total их нет'),
});

/** Что о проекте говорят и список, и он сам. */
export const ProjectSummaryFields = {
  projectId: ProjectState.entries.uuid,
  name: ProjectFields.name,
  customer: ProjectFields.customer,
  ownPolisId: ProjectFields.ownPolisId,
  current: ProjectFields.current,
  manager: v.pipe(
    PersonVo,
    v.description(
      'Руководитель: у проекта со своим полисом — нынешний руководитель полиса',
    ),
  ),
  acceptor: v.pipe(
    v.optional(PersonVo),
    v.description(
      'Кто принимает, возвращает и закрывает выполненным; нет — не назван: любой организатор управляющего полиса',
    ),
  ),
  managerLeft: F.boolean(
    'Руководитель цели вышел из компании: менять её он уже не может; у проекта со своим полисом — всегда нет',
  ),
  state: ProjectStanding,
  closed: v.pipe(
    v.optional(ClosingVo),
    v.description('Кто и когда закрыл проект; нет — открыт'),
  ),
  due: ProjectFields.due,
  firstDue: v.pipe(
    StageFields.due,
    v.description(
      'Первый названный срок проекта; остаётся, даже когда срок сняли; нет — срок не называли',
    ),
  ),
  dueMoves: F.int(
    'Сколько раз переносили или снимали срок самого проекта; назвать впервые — не перенос. Кто и почему — в истории',
  ),
  progress: v.pipe(
    ProgressVo,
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
  goals: v.pipe(
    v.optional(GoalCountVo),
    v.description(
      'Счёт целей, стоящих прямо внутри; нет — внутри ничего не заводили. Счёт стадий, ближайший срок, последний ход и приёмка — только о стадиях, и у цели с вложенными они пусты: сроки вложенных — в listNestedGoals',
    ),
  ),
};

const NextDueVo = v.object({
  stage: StageFields.stage,
  name: StageFields.name,
  due: v.pipe(StageFields.due, v.description('Срок стадии, день')),
  firstDue: v.pipe(
    StageFields.due,
    v.description('Первый срок этой стадии: не тот же — переносили'),
  ),
});

/** Дело в списке: `listProjects` и `getCurrent`. */
export const ListedProjectVo = v.object({
  ...ProjectSummaryFields,
  nextDue: v.pipe(
    v.optional(NextDueVo),
    v.description(
      'Стадия с самым ранним сроком среди непринятых, и с прошедшим; нет — сроков не называли, всё принято или проект закрыт',
    ),
  ),
});
