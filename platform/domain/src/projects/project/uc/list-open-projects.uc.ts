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
      names: v.pipe(
        v.optional(v.array(v.array(v.string()))),
        v.description(
          'Как звали: по уровням address — компания, внешние, сама цель, — в каждом нынешнее имя, за ним прежние. Нет — имён не меняли ни на одном уровне',
        ),
      ),
      goalId: v.pipe(
        v.optional(ProjectState.entries.uuid),
        v.description('Прямая внешняя цель вложенной; нет — цель верхняя'),
      ),
      aloneSince: v.pipe(
        v.optional(F.timestamp('начала в одиночку')),
        v.description(
          'С какого мига вложенная идёт одна: позднейшее из её начала и сдачи или закрытия шедших рядом; начало приложение — вместо начала миг заведения. Нет — не в работе, рядом идёт другая или цель верхняя',
        ),
      ),
      stages: PastStages.stages,
    }),
  ),
  errors: [],
  calls: [ListPolisesUcDef],
});
