import { ModuleDef } from 'dmg-core';
import { UserModuleDef } from '../user/contract';
import { TrapArDef } from './trap/trap.ar';
import { EditTrapUcDef } from './trap/uc/edit-trap.uc';
import { FindTrapsUcDef } from './trap/uc/find-traps.uc';
import { OpenTrapUcDef } from './trap/uc/open-trap.uc';
import { OutdateTrapUcDef } from './trap/uc/outdate-trap.uc';
import { RecordTrapUcDef } from './trap/uc/record-trap.uc';
// gen:defs:imports

export const TrapsModuleDef = ModuleDef.define({
  name: 'traps',
  label: 'Ловушки',
  description:
    'Общая база ошибок инструментов и окружения, на которые агенты уже налетали: симптом, причина, решение. Пишет тот агент, который налетел и разобрался; находит любой — по дословному тексту ошибки. Работы и вклада людей не касается: это «Труд».',
  dependsOn: [
    UserModuleDef,
    // gen:defs:dependsOn
  ],
  aggregates: [
    TrapArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    FindTrapsUcDef,
    OpenTrapUcDef,
    RecordTrapUcDef,
    EditTrapUcDef,
    OutdateTrapUcDef,
    // gen:defs:useCases
  ],
  reactions: [
    // gen:defs:reactions
  ],
  jobs: [
    // gen:defs:jobs
  ],
});
