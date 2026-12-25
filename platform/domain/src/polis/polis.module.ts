import { ModuleDef } from 'dmg-core';
import { UserModuleDef } from '../user/contract';
import { PolisArDef } from './polis/polis.ar';
import {
  AcceptMemberUcDef,
  ExternalAcceptMemberUcDef,
} from './polis/uc/accept-member.uc';
import { AddOrganizerUcDef } from './polis/uc/add-organizer.uc';
import { ChangeLeaderUcDef } from './polis/uc/change-leader.uc';
import { CorrectBasisUcDef } from './polis/uc/correct-basis.uc';
import { DescribePolisUcDef } from './polis/uc/describe-polis.uc';
import { ExcludeMemberUcDef } from './polis/uc/exclude-member.uc';
import { FoundPolisUcDef } from './polis/uc/found-polis.uc';
import { ExternalGetPolisUcDef, GetPolisUcDef } from './polis/uc/get-polis.uc';
import { GrantVoiceUcDef } from './polis/uc/grant-voice.uc';
import { LeavePolisUcDef } from './polis/uc/leave-polis.uc';
import {
  ExternalListPolisesUcDef,
  ListPolisesUcDef,
} from './polis/uc/list-polises.uc';
import { RegisterPolisUcDef } from './polis/uc/register-polis.uc';
import { RemoveOrganizerUcDef } from './polis/uc/remove-organizer.uc';
import { RenamePolisUcDef } from './polis/uc/rename-polis.uc';
import { RevokeVoiceUcDef } from './polis/uc/revoke-voice.uc';
import { SetVoicePathUcDef } from './polis/uc/set-voice-path.uc';
// gen:defs:imports

export const PolisModuleDef = ModuleDef.define({
  name: 'polis',
  label: 'Полис',
  description:
    'Компания, проект-полис или отдел-полис: внутри кого стоит, руководитель, организаторы, члены, голос и путь к нему. Каждая перемена остаётся событием, которое нельзя подчистить: прочесть их — в «Истории». О долях и проектах не знает.',
  dependsOn: [
    UserModuleDef,
    // gen:defs:dependsOn
  ],
  aggregates: [
    PolisArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    RegisterPolisUcDef,
    FoundPolisUcDef,
    SetVoicePathUcDef,
    RenamePolisUcDef,
    DescribePolisUcDef,
    AcceptMemberUcDef,
    GrantVoiceUcDef,
    RevokeVoiceUcDef,
    ExcludeMemberUcDef,
    LeavePolisUcDef,
    AddOrganizerUcDef,
    RemoveOrganizerUcDef,
    ChangeLeaderUcDef,
    CorrectBasisUcDef,
    ListPolisesUcDef,
    GetPolisUcDef,
    // gen:defs:useCases
  ],
  reactions: [
    // gen:defs:reactions
  ],
  jobs: [
    // gen:defs:jobs
  ],
});

/**
 * Договор модуля для других приложений: чтения и действия, кроме
 * регистрации и заведения внутри. Подпись называет
 * продукт — граф приложения пишет лишь «внешний модуль».
 */
export const ExternalPolisModuleDef = ModuleDef.define({
  name: PolisModuleDef.name,
  label: 'Полис (open-polis)',
  description:
    'Компания, проект-полис или отдел-полис: внутри кого стоит, руководитель, организаторы, члены, голос и путь к нему — прочитать и изменить от имени человека, право проверяет open-polis. Заводят полис только там.',
  external: true,
  dependsOn: [],
  aggregates: [PolisArDef],
  useCases: [
    SetVoicePathUcDef,
    RenamePolisUcDef,
    DescribePolisUcDef,
    ExternalAcceptMemberUcDef,
    GrantVoiceUcDef,
    RevokeVoiceUcDef,
    ExcludeMemberUcDef,
    LeavePolisUcDef,
    AddOrganizerUcDef,
    RemoveOrganizerUcDef,
    ChangeLeaderUcDef,
    CorrectBasisUcDef,
    ExternalGetPolisUcDef,
    ExternalListPolisesUcDef,
  ],
  reactions: [],
  jobs: [],
});
