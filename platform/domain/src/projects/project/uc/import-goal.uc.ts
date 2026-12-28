import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { TaskEvents } from '../../task/task.events';
import {
  AppTaskInputFields,
  TaskFields,
  TaskInputFields,
} from '../../task/task.state';
import { ImportGoalRules } from '../import-goal.rules';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectRules } from '../project.rules';
import { ProjectInputFields, ProjectState } from '../project.state';

// Временно, 270: операция уйдёт, когда школа скажет, что перенос сошёлся.

const lesson = v.strictObject({
  key: AppTaskInputFields.key,
  text: TaskInputFields.text,
  from: F.day('начала урока'),
  to: F.day('конца урока'),
  outcome: v.pipe(
    v.picklist(['done', 'cancelled']),
    v.description('Чем кончился: сделан или больше не нужен'),
  ),
});

const closed = v.variant('outcome', [
  v.strictObject({
    outcome: v.pipe(v.literal('completed'), v.description('Цель выполнена')),
    day: F.day('закрытия цели'),
    words: ProjectInputFields.words,
  }),
  v.strictObject({
    outcome: v.pipe(
      v.literal('stopped'),
      v.description('Цель остановлена: начали и не закончили'),
    ),
    day: F.day('закрытия цели'),
    reason: ProjectInputFields.reason,
  }),
]);

/** Право — приложение ведёт полис, `ownerAlone`: проверяет сама операция. */
const IMPORT_GOAL = {
  name: 'importGoal',
  label: 'Перенести прошлую цель',
  description:
    'Временная, для переноса прошлого, будет удалена. Приложение, которое ведёт полис, заводит в его «Делах» прошлую цель одного человека вместе с её уроками: уроки — закрытые задачи приложения вида kind, исполнитель у всех один, personId. У цели, её закрытия, начала и конца каждого урока — свой день, happened, с пометкой imported; at и since — день записи. Названо closed — цель закрыта, и её примет и закрытый полис, а ведущий может уже не быть его членом; не названо — остаётся открытой, полис открыт, ведущий — его член. Любой день — не позже сегодняшнего, по UTC, иначе PROJECT_DAY_AHEAD и не записано ничего; порядок дней не сверяется. Цель с этим id в этом полисе уже есть — imported: false, ничего не записано и не сверено: повторять безопасно, исправить повтором нельзя. SERVER_INTERNAL — повтори тем же составом и в тот же полис: уроки вторыми не лягут; то же и на повтор — цель или уроки остались без истории, повторами не исправить. Событий приложениям нет.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['system'],
  visible: true,
  policy: allowAll,
  rules: [
    ProjectRules.rules.idFree,
    ImportGoalRules.rules.daysPast,
    ProjectRules.rules.nameFree,
    ImportGoalRules.rules.placeOpen,
    ProjectRules.rules.managerIsMember,
  ],
  input: actionInput({
    projectId: v.pipe(
      ProjectState.entries.uuid,
      v.description('Id цели от приложения: по нему узнаётся повтор'),
    ),
    polisId: ProjectState.entries.polisId,
    name: ProjectInputFields.name,
    result: ProjectInputFields.result,
    managerId: F.uuid('того, кто вёл цель'),
    personId: TaskFields.assigneeId,
    day: F.day('начала цели'),
    kind: AppTaskInputFields.kind,
    lessons: v.pipe(
      v.array(lesson),
      v.minLength(1, 'Нужен хотя бы один урок'),
      v.description('Прошлые уроки, все закрытые'),
    ),
    closed: v.pipe(
      v.optional(closed),
      v.description('Чем и когда кончилась; нет — цель остаётся открытой'),
    ),
  }),
  output: v.object({
    projectId: ProjectState.entries.uuid,
    imported: F.boolean('true — записано сейчас; false — цель уже была'),
  }),
  errors: [
    PolisErrors.NOT_FOUND,
    ProjectErrors.ID_TAKEN,
    ProjectErrors.DAY_AHEAD,
    ProjectErrors.NAME_TAKEN,
    PolisErrors.CLOSED,
    ProjectErrors.MANAGER_NOT_MEMBER,
  ],
  emits: [
    TaskEvents.appOpened,
    TaskEvents.appClosed,
    ProjectEvents.created,
    ProjectEvents.completed,
    ProjectEvents.stopped,
  ],
} as const;

export const ImportGoalUcDef = UseCaseDef.define({
  ...IMPORT_GOAL,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalImportGoalUcDef = UseCaseDef.define(IMPORT_GOAL);
