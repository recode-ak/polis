import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectPolicy } from '../project.policy';
import { ProjectFields, ProjectState } from '../project.state';

export const DisconnectRepoUcDef = UseCaseDef.define({
  name: 'disconnectRepo',
  label: 'Отключить репозиторий',
  description:
    'Отключает репозиторий от проекта, в каком бы виде его ни назвать: он свободен для других. Причина обязательна. Адрес остаётся в истории. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user'],
  visible: true,
  policy: ProjectPolicy.rules.canManage,
  calls: [GetPolisUcDef],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    repo: ProjectFields.repo,
    reason: ProjectFields.reason,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.CLOSED,
    ProjectErrors.REPO_ADDRESS_INVALID,
    ProjectErrors.REPO_NOT_CONNECTED,
  ],
  emits: [],
});
