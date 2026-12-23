import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';
import { ProjectFields, StageFields, StageState } from './project.state';

export const ProjectErrors = ErrorDef.define('PROJECT', {
  NOT_FOUND: {
    kind: 'not_found',
    label: 'Проекта нет',
    description: 'Проекта с таким идентификатором нет.',
    payload: v.object({ projectId: F.uuid('проекта') }),
  },
  NAME_TAKEN: {
    kind: 'conflict',
    label: 'Имя занято',
    description:
      'Имя стоит у другого проекта этой компании. Регистр и лишние пробелы не в счёт.',
    payload: v.object({ name: ProjectFields.name }),
  },
  MANAGER_NOT_MEMBER: {
    kind: 'conflict',
    label: 'Вести проект может только член компании',
    description: 'Человек, которого назвали ведущим, сейчас не член компании.',
    payload: v.object({ managerId: ProjectFields.managerId }),
  },
  STAGE_NOT_FOUND: {
    kind: 'not_found',
    label: 'Стадии нет',
    description: 'В плане проекта нет стадии с таким номером.',
    payload: v.object({ stage: StageFields.stage }),
  },
  STAGE_WRONG_STATE: {
    kind: 'conflict',
    label: 'Стадия не в том состоянии',
    description:
      'Начинают ту, что дальше, сдают ту, что идёт, принимают сданную. Принятая не возвращается: доделка — новая стадия.',
    payload: v.object({ stage: StageFields.stage, state: StageState }),
  },
});
