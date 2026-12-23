import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectPolicy } from '../project.policy';
import { ProjectRules } from '../project.rules';
import { ProjectFields, ProjectState } from '../project.state';

export const ConnectRepoUcDef = UseCaseDef.define({
  name: 'connectRepo',
  label: 'Подключить репозиторий',
  description:
    'Называет репозиторий проекта; один и тот же узнаётся, как бы его ни записали: git@…, https://… или хост/путь. Репозиторий бывает у одного открытого проекта; занят — отказ назовёт тот проект, даже чужой компании. Право на репозиторий не проверяется. Адрес, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать, имя закрытого репозитория — тоже.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user'],
  visible: true,
  policy: ProjectPolicy.rules.canManage,
  rules: [ProjectRules.rules.repoFree],
  calls: [GetPolisUcDef],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    repo: ProjectFields.repo,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.CLOSED,
    ProjectErrors.REPO_ADDRESS_INVALID,
    ProjectErrors.REPO_TAKEN,
    ProjectErrors.NOTHING_CHANGED,
  ],
  emits: [],
});
