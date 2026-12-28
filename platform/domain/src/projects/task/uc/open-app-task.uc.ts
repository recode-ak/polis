import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectErrors } from '../../project/project.errors';
import { ProjectRules } from '../../project/project.rules';
import { TaskArDef } from '../task.ar';
import { TaskErrors } from '../task.errors';
import { TaskEvents } from '../task.events';
import { TaskRules } from '../task.rules';
import {
  AppTaskInput,
  AppTaskInputFields,
  AppTaskQuiet,
  TaskState,
} from '../task.state';
import { TaskNoticeEvents } from '../task-notice.events';

/** Право — хозяин полиса, `ownerAlone`: его проверяет сама операция. */
const OPEN_APP_TASK = {
  name: 'openAppTask',
  label: 'Открыть задачу приложения',
  description:
    'Приложение, которое ведёт полис, открывает в нём задачу людям: сделать дело в самом приложении — разобрать заявку, ответить. Зовёт его приложение само, со своей подписью: имя берётся из неё; прочим — ACCESS_DENIED. Своя открытая задача с теми же kind и key уже есть — она становится такой, как сказано, а не названное снимается; всё то же — ничего не записано. Поэтому повтор безопасен. Закрытую это не откроет: появится новая. openedFor — кому задача пришла впервые: у новой — все, у прежней — кого в её списке не было. Уведомлять по нему нельзя: ответ потерялся, а задача записана — повтор вернёт пустой список. Уведомляют по событию opened: оно уходит открывшему приложению о каждом, кому задача досталась впервые; с quiet — ни о ком. Состоят ли люди в полисе, не проверяется. Люди её видят, но сделать с ней ничего не могут: закрывает её приложение, closeAppTask. Закрытый полис и сданная вложенная цель задач не берут. Всё видно всем и остаётся в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: TaskArDef,
  callers: ['system'],
  visible: true,
  policy: allowAll,
  rules: [
    ProjectRules.rules.polisOpen,
    TaskRules.rules.goalNotProject,
    TaskRules.rules.goalIsHere,
    TaskRules.rules.goalOpen,
    TaskRules.rules.goalNotSubmitted,
  ],
  input: actionInput({
    kind: AppTaskInputFields.kind,
    ...AppTaskInput,
    quiet: AppTaskQuiet,
  }),
  output: v.object({
    taskId: TaskState.entries.uuid,
    openedFor: v.pipe(
      v.array(F.uuid('человека')),
      v.description(
        'Кому задача пришла впервые этим вызовом; пусто — все в её списке уже были, и на повтор тоже',
      ),
    ),
  }),
  errors: [
    PolisErrors.NOT_FOUND,
    ProjectErrors.NOT_FOUND,
    PolisErrors.CLOSED,
    ProjectErrors.HAS_OWN_POLIS,
    TaskErrors.GOAL_ELSEWHERE,
    ProjectErrors.CLOSED,
    ProjectErrors.GOAL_WRONG_STATE,
  ],
  emits: [TaskEvents.appOpened, TaskEvents.appChanged, TaskNoticeEvents.opened],
} as const;

export const OpenAppTaskUcDef = UseCaseDef.define({
  ...OPEN_APP_TASK,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalOpenAppTaskUcDef = UseCaseDef.define(OPEN_APP_TASK);
