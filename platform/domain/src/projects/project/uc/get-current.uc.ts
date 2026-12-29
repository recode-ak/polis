import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '../../../polis/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { TaskDetailFields } from '../../task/task-summary';
import { PastProgress } from '../past-stages';
import { ProjectArDef } from '../project.ar';
import { ProjectState } from '../project.state';
import { ListedProjectVo } from '../project-summary';

const goalsOf = <G extends v.GenericSchema>(goal: G) =>
  v.pipe(
    v.array(goal),
    v.description('Открытые цели в «Текущих», давние первыми'),
  );

/** Открыто всем, и гостю, как и сами списки целей и задач. */
const GET_CURRENT = {
  name: 'getCurrent',
  label: '«Текущие» полиса',
  description:
    'Чем полис занят сейчас: открытые цели и задачи в его «Текущих» — двумя списками, в каждом давние первыми, по дню заведения, а задача приложения — по дню, с которого ждёт, app.since: перемещение порядка не меняет. Цель — такая же, как в listProjects, задача — как в listTasks. Цель внутри другой в «Текущих» не стоит: её дают goals внешней и listNestedGoals. Задачи, лежащие в целях, сюда не входят, и у цели из «Текущих»: их даёт listTasks с goalId. Закрытое — в listProjects и listTasks; у закрытого полиса оба списка пусты.',
  type: 'query',
  aggregate: ProjectArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({ polisId: ProjectState.entries.polisId }),
  output: v.object({
    goals: goalsOf(ListedProjectVo),
    tasks: v.pipe(
      v.array(v.object(TaskDetailFields)),
      v.description('Открытые задачи вне целей, давние первыми'),
    ),
  }),
  errors: [PolisErrors.NOT_FOUND],
  visible: true,
} as const;

export const GetCurrentUcDef = UseCaseDef.define({
  ...GET_CURRENT,
  output: v.object({
    ...GET_CURRENT.output.entries,
    goals: goalsOf(v.object({ ...ListedProjectVo.entries, ...PastProgress })),
  }),
  calls: [GetPolisUcDef, GetParticipantsUcDef, GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalGetCurrentUcDef = UseCaseDef.define(GET_CURRENT);
