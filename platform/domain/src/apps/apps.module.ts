import { ModuleDef } from 'dmg-core';
import { AppArDef } from './app/app.ar';
import { ListAppsUcDef } from './app/uc/list-apps.uc';
// gen:defs:imports

export const AppsModuleDef = ModuleDef.define({
  name: 'apps',
  label: 'Приложения',
  description:
    'Какие приложения работают вместе с polis: имя и подпись. Список — в коде и меняется с выпуском; модуль ничего не хранит и не меняет.',
  dependsOn: [
    // gen:defs:dependsOn
  ],
  aggregates: [
    AppArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    ListAppsUcDef,
    // gen:defs:useCases
  ],
  reactions: [
    // gen:defs:reactions
  ],
  jobs: [
    // gen:defs:jobs
  ],
});

/** Договор модуля для других приложений: только чтение. */
export const ExternalAppsModuleDef = ModuleDef.define({
  name: AppsModuleDef.name,
  label: 'Приложения (open-polis)',
  description:
    'Какие приложения знает open-polis: имя и подпись, для чтения. Имя вечно, по нему приложение узнаёт себя.',
  external: true,
  dependsOn: [],
  aggregates: [AppArDef],
  useCases: [ListAppsUcDef],
  reactions: [],
  jobs: [],
});
