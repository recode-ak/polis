import { ModuleDef } from 'dmg-core';
import { UsersModuleDef } from '../users/contract';
import { PolisArDef } from './polis/polis.ar';
import { GetPolisUcDef } from './polis/uc/get-polis.uc';
import { GetPolisHistoryUcDef } from './polis/uc/get-polis-history.uc';
import { ListPolisesUcDef } from './polis/uc/list-polises.uc';
import { RegisterPolisUcDef } from './polis/uc/register-polis.uc';
import { SetVoicePathUcDef } from './polis/uc/set-voice-path.uc';
// gen:defs:imports

export const PolisModuleDef = ModuleDef.define({
  name: 'polis',
  label: 'Полис',
  description:
    'Компания, её руководитель, путь к голосу и история, которую нельзя подчистить. О долях и проектах не знает.',
  dependsOn: [
    UsersModuleDef,
    // gen:defs:dependsOn
  ],
  aggregates: [
    PolisArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    RegisterPolisUcDef,
    SetVoicePathUcDef,
    ListPolisesUcDef,
    GetPolisUcDef,
    GetPolisHistoryUcDef,
    // gen:defs:useCases
  ],
  reactions: [
    // gen:defs:reactions
  ],
  jobs: [
    // gen:defs:jobs
  ],
});
