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
    'Временная, для переноса прошлого, будет удалена. Приложение, которое ведёт полис, заводит в его «Делах» прошлую цель одного человека вместе с её уроками: уроки — закрытые задачи приложения вида kind, исполнитель у всех один, personId. У цели, её закрытия, начала и конца каждого урока — свой день, happened, с пометкой imported; at и since — день записи. Названо closed — цель закрыта, и её примет и закрытый полис, а ведущий может уже не быть его членом; не названо — остаётся открытой, полис открыт, ведущий — его член. Любой день — не позже сегодняшнего, по UTC, иначе PROJECT_DAY_AHEAD и не записано ничего; порядок дней не сверяется. Назван goalId — цель встаёт внутрь этой, последней или перед before: закрытая — и в закрытую, открытая — только в открытую; в сданную, в проект со своим полисом и в цель со стадиями не кладут; имя свободно среди соседних, внешняя не меняется, дни с её днями не сверяются. Ход такой цели: были уроки — открытая и остановленная начаты, started, днём day; уроков нет — next; выполненная — done. Уроков может не быть: потерянных такой вызов не заметит. Цель с этим id на этом же месте уже есть — imported: false, ничего не записано и не сверено: повторять безопасно, исправить повтором нельзя. Она стоит в другом месте, верхней или в другой цели, — PROJECT_ID_TAKEN. SERVER_INTERNAL — повтори тем же составом и в тот же полис: уроки вторыми не лягут; то же и на повтор — цель или уроки остались без истории, повторами не исправить. Событий приложениям нет.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['system'],
  visible: true,
  policy: allowAll,
  rules: [
    ProjectRules.rules.idFree,
    ImportGoalRules.rules.daysPast,
    ImportGoalRules.rules.outerHere,
    ImportGoalRules.rules.outerIsGoal,
    ImportGoalRules.rules.outerTakes,
    ImportGoalRules.rules.outerNotWaiting,
    ImportGoalRules.rules.outerPlan,
    ImportGoalRules.rules.beforeNeighbour,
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
    goalId: v.pipe(
      v.optional(ProjectState.entries.uuid),
      v.description('Внешняя цель того же полиса; нет — кладут верхнюю'),
    ),
    before: v.pipe(
      v.optional(ProjectState.entries.uuid),
      v.description('Перед какой соседней поставить; нет — последней'),
    ),
    name: ProjectInputFields.name,
    result: ProjectInputFields.result,
    managerId: F.uuid('того, кто вёл цель'),
    personId: TaskFields.assigneeId,
    day: F.day('начала цели'),
    kind: AppTaskInputFields.kind,
    lessons: v.pipe(
      v.array(lesson),
      v.description(
        'Прошлые уроки, все закрытые; пусто — своих у цели не было',
      ),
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
    ProjectErrors.NOT_FOUND,
    ProjectErrors.HAS_OWN_POLIS,
    ProjectErrors.CLOSED,
    ProjectErrors.GOAL_WRONG_STATE,
    ProjectErrors.PLAN_BUSY,
    ProjectErrors.NAME_TAKEN,
    PolisErrors.CLOSED,
    ProjectErrors.MANAGER_NOT_MEMBER,
  ],
  emits: [
    TaskEvents.appOpened,
    TaskEvents.appClosed,
    ProjectEvents.created,
    ProjectEvents.goalStarted,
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
