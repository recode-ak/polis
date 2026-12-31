import { AppDef } from 'dmg-core';
import { ActivitiesModuleDef } from './activities/contract';
import { AppsModuleDef } from './apps/contract';
import { ArtifactsModuleDef } from './artifacts/contract';
import { HistoryModuleDef } from './history/contract';
import { LaborModuleDef } from './labor/contract';
import { PolisModuleDef } from './polis/contract';
import { MembershipProcessDef } from './processes/membership.process';
import { WorkRecordProcessDef } from './processes/work-record.process';
import { ProjectsModuleDef } from './projects/contract';
import { QuestionnairesModuleDef } from './questionnaires/contract';
import { ReportsModuleDef } from './reports/contract';
import { TrapsModuleDef } from './traps/contract';
import { UserModuleDef } from './user/contract';
// gen:imports

/** Манифест приложения: полный состав модулей (MAN-15). */
export const PolisAppDef = AppDef.define({
  name: 'polis',
  label: 'polis',
  description:
    'Инструмент сообщества: вклад даёт признание, признание — полномочия',
  modules: [
    UserModuleDef,
    PolisModuleDef,
    ProjectsModuleDef,
    ArtifactsModuleDef,
    LaborModuleDef,
    HistoryModuleDef,
    AppsModuleDef,
    ReportsModuleDef,
    TrapsModuleDef,
    QuestionnairesModuleDef,
    ActivitiesModuleDef,
    // gen:modules
  ],
  processes: [MembershipProcessDef, WorkRecordProcessDef],
});
