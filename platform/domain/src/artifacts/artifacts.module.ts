import { ModuleDef } from 'dmg-core';
import { ProjectsModuleDef } from '../projects/contract';
import { ParseQuietSessionsJobDef } from './session/job/parse-quiet-sessions.job';
import { SessionArDef } from './session/session.ar';
import { AcceptSessionPartUcDef } from './session/uc/accept-session-part.uc';
import { ConfirmRecordedUcDef } from './session/uc/confirm-recorded.uc';
import { ListParsedWorkUcDef } from './session/uc/list-parsed-work.uc';
// gen:defs:imports

export const ArtifactsModuleDef = ModuleDef.define({
  name: 'artifacts',
  label: 'Артефакты',
  description:
    'Сырьё, по которому видно работу: сессии агентов. Принимает их, раскладывает по проектам, вырезает секреты и хранит очищенным; чужого не хранит. Когда сессия затихла, просит модель сказать, что в ней сделано, и отдаёт это «Труду». Чей репозиторий и что обещает проект, спрашивает у «Проектов». Само сырьё никому не выдаётся.',
  dependsOn: [
    ProjectsModuleDef,
    // gen:defs:dependsOn
  ],
  aggregates: [
    SessionArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    AcceptSessionPartUcDef,
    ListParsedWorkUcDef,
    ConfirmRecordedUcDef,
    // gen:defs:useCases
  ],
  reactions: [
    // gen:defs:reactions
  ],
  jobs: [
    ParseQuietSessionsJobDef,
    // gen:defs:jobs
  ],
});
