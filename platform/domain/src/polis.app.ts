import { AppDef } from 'dmg-core';
import { PolisModuleDef } from './polis/contract';
import { MembershipProcessDef } from './processes/membership.process';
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
    // gen:modules
  ],
  processes: [MembershipProcessDef],
});
