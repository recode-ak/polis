import { AppDef } from 'dmg-core';
import { PolisModuleDef } from './polis/contract';
import { MembershipProcessDef } from './processes/membership.process';
import { StageAcceptanceProcessDef } from './processes/stage-acceptance.process';
import { ProjectsModuleDef } from './projects/contract';
import { UsersModuleDef } from './users/contract';
// gen:imports

/** Манифест приложения: полный состав модулей (MAN-15). */
export const PolisAppDef = AppDef.define({
  name: 'polis',
  label: 'polis',
  description:
    'Инструмент сообщества: вклад даёт признание, признание — полномочия',
  modules: [
    UsersModuleDef,
    PolisModuleDef,
    ProjectsModuleDef,
    // gen:modules
  ],
  processes: [MembershipProcessDef, StageAcceptanceProcessDef],
});
