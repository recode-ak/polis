import { HappenedField, PersonVo } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import {
  ProjectFields,
  ProjectStanding,
  ProjectState,
  StageFields,
} from './project.state';
import { AcceptanceVo, ReturnVo, SubmissionVo } from './project-said';
import { ProjectSummaryFields } from './project-summary';

const { projectId, name, managerLeft, closed } = ProjectSummaryFields;
const { firstDue, dueMoves, goals } = ProjectSummaryFields;

/** Вложенная цель в ответах: строка обоих чтений и `nested` в `getProject`. */
export const NestedGoalVo = v.object({
  projectId,
  goalId: F.uuid('внешней цели: в ней эта стоит насовсем'),
  name,
  result: ProjectFields.result,
  check: v.pipe(
    v.optional(StageFields.check),
    v.description('Как проверить, что готово; нет — не сказано'),
  ),
  due: ProjectFields.due,
  firstDue,
  dueMoves,
  manager: v.pipe(PersonVo, v.description('Руководитель вложенной')),
  managerLeft,
  customer: v.pipe(
    ProjectFields.customer,
    v.description(
      'Заказчик верхней цели: у вложенной своего нет; нет — его не назвали',
    ),
  ),
  state: ProjectStanding,
  step: v.pipe(
    F.picklist(
      ['next', 'started', 'submitted', 'accepted', 'done'],
      'Ход вложенной',
    ),
    v.description(
      'Ход: next — впереди, started — в работе, submitted — сдана, accepted — принял человек, done — выполнило приложение, без приёмки. У остановленной — на чём стояла, поэтому «ждёт приёмки» — это submitted при state: open. Возвращённая — снова started, с returned',
    ),
  ),
  submission: v.pipe(
    v.optional(SubmissionVo),
    v.description(
      'Последняя сдача; остаётся и после возврата, и после приёмки; нет — не сдавали',
    ),
  ),
  returned: v.pipe(
    v.optional(ReturnVo),
    v.description(
      'Последний возврат: кто, когда и что доделать; остаётся и после новой сдачи; нет — не возвращали',
    ),
  ),
  acceptance: v.pipe(
    v.optional(AcceptanceVo),
    v.description(
      'Кто принял, когда, с какими словами и на каком основании; нет — не принимали',
    ),
  ),
  since: F.timestamp('заведения'),
  happened: HappenedField,
  closed,
  goals,
  within: v.pipe(
    v.array(v.object({ projectId: ProjectState.entries.uuid, name })),
    v.description('Внешние над ней, сверху вниз: последняя — прямая'),
  ),
  acceptors: v.pipe(
    v.array(PersonVo),
    v.description(
      'Кто вправе принять и вернуть, будь она сдана сейчас: названный, нет — руководитель прямой внешней; у внешней со своим полисом его нет — все организаторы. Пусто — решающий ушёл из полиса: пока не назовут другого, не решит никто. У закрытой решать уже нечего',
    ),
  ),
  acceptor: v.pipe(
    v.optional(
      v.object({
        ...PersonVo.entries,
        projectId: v.pipe(
          ProjectState.entries.uuid,
          v.description('У какой цели назван: у этой или у прямой внешней'),
        ),
      }),
    ),
    v.description(
      'Кого назвали принимать; нет — не назван ни здесь, ни у прямой внешней: решает её руководитель, и тогда можно со слов заказчика',
    ),
  ),
});
