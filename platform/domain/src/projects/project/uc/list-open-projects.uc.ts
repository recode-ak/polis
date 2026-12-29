import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ListPolisesUcDef } from '../../../polis/contract';
import { PastStages } from '../past-stages';
import { ProjectArDef } from '../project.ar';
import { ProjectState } from '../project.state';

/** Для того, кто называет проект словами: агента и приёма сессий. */
export const ListOpenProjectsUcDef = UseCaseDef.define({
  name: 'listOpenProjects',
  label: 'Открытые проекты',
  description:
    'Открытые проекты всех компаний и то, как их назвать: «компания/проект» по нынешним именам, вложенная цель — своей строкой, «компания/проект/цель» на любую глубину.',
  type: 'query',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  policy: allowAll,
  input: actionInput({}),
  output: v.array(
    v.object({
      projectId: ProjectState.entries.uuid,
      address: F.string(
        'Как назвать проект: «компания/проект», вложенную цель — с именами всех внешних: «компания/проект/цель»',
      ),
      goalId: v.pipe(
        v.optional(ProjectState.entries.uuid),
        v.description('Прямая внешняя цель вложенной; нет — цель верхняя'),
      ),
      runningSince: v.pipe(
        v.optional(F.timestamp('начала')),
        v.description(
          'Вложенная в работе, и с какого мига; начало приложение — с мига заведения: своего оно не хранит. Нет — не в работе или верхняя',
        ),
      ),
      stages: PastStages.stages,
    }),
  ),
  errors: [],
  calls: [ListPolisesUcDef],
});
