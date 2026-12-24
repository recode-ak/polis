import { ModuleDef } from 'dmg-core';
import { ProjectsModuleDef } from '../projects/contract';
import { SessionArDef } from './session/session.ar';
import { AcceptSessionPartUcDef } from './session/uc/accept-session-part.uc';
// gen:defs:imports

export const ArtifactsModuleDef = ModuleDef.define({
  name: 'artifacts',
  label: 'Артефакты',
  description:
    'Сырьё, по которому видно работу: сессии агентов. Принимает их, раскладывает по проектам, вырезает секреты и хранит очищенным; чужого не хранит. Чей репозиторий, спрашивает у «Проектов». Само сырьё никому не выдаётся.',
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
    // gen:defs:useCases
  ],
  reactions: [
    // gen:defs:reactions
  ],
  jobs: [
    // gen:defs:jobs
  ],
});
