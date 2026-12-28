import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ListPolisesUcDef } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectState, StageFields, StageState } from '../project.state';

/** Для того, кто называет проект словами: агента и приёма сессий. */
export const ListOpenProjectsUcDef = UseCaseDef.define({
  name: 'listOpenProjects',
  label: 'Открытые проекты',
  description:
    'Открытые проекты всех компаний и то, как их назвать: «компания/проект» по нынешним именам, вложенная цель — своей строкой, «компания/проект/цель» на любую глубину, — и стадии, которые ещё не приняты.',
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
      stages: v.pipe(
        v.array(
          v.object({
            stage: StageFields.stage,
            name: StageFields.name,
            state: StageState,
          }),
        ),
        v.description('Непринятые стадии по порядку плана'),
      ),
    }),
  ),
  errors: [],
  calls: [ListPolisesUcDef],
});
