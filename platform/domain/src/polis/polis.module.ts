import { ModuleDef } from 'dmg-core';
import { UsersModuleDef } from '../users/contract';
import { PolisArDef } from './polis/polis.ar';
import { AcceptMemberUcDef } from './polis/uc/accept-member.uc';
import { CorrectBasisUcDef } from './polis/uc/correct-basis.uc';
import { DescribePolisUcDef } from './polis/uc/describe-polis.uc';
import { ExcludeMemberUcDef } from './polis/uc/exclude-member.uc';
import { GetPolisUcDef } from './polis/uc/get-polis.uc';
import { GetPolisHistoryUcDef } from './polis/uc/get-polis-history.uc';
import { GrantVoiceUcDef } from './polis/uc/grant-voice.uc';
import { LeavePolisUcDef } from './polis/uc/leave-polis.uc';
import { ListPolisesUcDef } from './polis/uc/list-polises.uc';
import { RegisterPolisUcDef } from './polis/uc/register-polis.uc';
import { RenamePolisUcDef } from './polis/uc/rename-polis.uc';
import { RevokeVoiceUcDef } from './polis/uc/revoke-voice.uc';
import { SetVoicePathUcDef } from './polis/uc/set-voice-path.uc';
// gen:defs:imports

export const PolisModuleDef = ModuleDef.define({
  name: 'polis',
  label: 'Полис',
  description:
    'Компания, её руководитель, члены, голос, путь к нему и история, которую нельзя подчистить. О долях и проектах не знает.',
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
    RenamePolisUcDef,
    DescribePolisUcDef,
    AcceptMemberUcDef,
    GrantVoiceUcDef,
    RevokeVoiceUcDef,
    ExcludeMemberUcDef,
    LeavePolisUcDef,
    CorrectBasisUcDef,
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
