import { ModuleDef } from 'dmg-core';
import { UserModuleDef } from '../user/contract';
import { PolisArDef } from './polis/polis.ar';
import {
  AcceptMemberUcDef,
  ExternalAcceptMemberUcDef,
} from './polis/uc/accept-member.uc';
import { AddOrganizerUcDef } from './polis/uc/add-organizer.uc';
import {
  AddParticipantUcDef,
  ExternalAddParticipantUcDef,
} from './polis/uc/add-participant.uc';
import { ChangeLeaderUcDef } from './polis/uc/change-leader.uc';
import { CloseEnrollmentUcDef } from './polis/uc/close-enrollment.uc';
import { ClosePolisUcDef } from './polis/uc/close-polis.uc';
import { CorrectBasisUcDef } from './polis/uc/correct-basis.uc';
import { DescribePolisUcDef } from './polis/uc/describe-polis.uc';
import { EndParticipationUcDef } from './polis/uc/end-participation.uc';
import { EnterPolisUcDef } from './polis/uc/enter-polis.uc';
import { ExcludeMemberUcDef } from './polis/uc/exclude-member.uc';
import {
  ExternalFoundPolisUcDef,
  FoundPolisUcDef,
} from './polis/uc/found-polis.uc';
import {
  ExternalGetParticipantsUcDef,
  GetParticipantsUcDef,
} from './polis/uc/get-participants.uc';
import { ExternalGetPolisUcDef, GetPolisUcDef } from './polis/uc/get-polis.uc';
import { GrantVoiceUcDef } from './polis/uc/grant-voice.uc';
import { JoinPolisUcDef } from './polis/uc/join-polis.uc';
import { LeaveParticipationUcDef } from './polis/uc/leave-participation.uc';
import { LeavePolisUcDef } from './polis/uc/leave-polis.uc';
import {
  ExternalListPersonParticipationsUcDef,
  ListPersonParticipationsUcDef,
} from './polis/uc/list-person-participations.uc';
import {
  ExternalListPolisesUcDef,
  ListPolisesUcDef,
} from './polis/uc/list-polises.uc';
import { OpenEnrollmentUcDef } from './polis/uc/open-enrollment.uc';
import { RegisterPolisUcDef } from './polis/uc/register-polis.uc';
import { RemoveOrganizerUcDef } from './polis/uc/remove-organizer.uc';
import { RenamePolisUcDef } from './polis/uc/rename-polis.uc';
import { RevokeVoiceUcDef } from './polis/uc/revoke-voice.uc';
import { SetOutcomeUcDef } from './polis/uc/set-outcome.uc';
import { SetOwnerAppUcDef } from './polis/uc/set-owner-app.uc';
import { SetPolisKindUcDef } from './polis/uc/set-polis-kind.uc';
import { SetVoicePathUcDef } from './polis/uc/set-voice-path.uc';
// gen:defs:imports

export const PolisModuleDef = ModuleDef.define({
  name: 'polis',
  label: 'Полис',
  description:
    'Компания, проект-полис или подразделение: внутри кого стоит, руководитель, организаторы, члены, голос и путь к нему, участники и набор, приложение-хозяин. Каждая перемена остаётся событием, которое нельзя подчистить: прочесть их — в «Истории». О долях и проектах не знает.',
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
    EnterPolisUcDef,
    RemoveOrganizerUcDef,
    ChangeLeaderUcDef,
    SetOwnerAppUcDef,
    OpenEnrollmentUcDef,
    CloseEnrollmentUcDef,
    JoinPolisUcDef,
    AddParticipantUcDef,
    EndParticipationUcDef,
    LeaveParticipationUcDef,
    SetOutcomeUcDef,
    CorrectBasisUcDef,
    ListPolisesUcDef,
    GetPolisUcDef,
    GetParticipantsUcDef,
    ListPersonParticipationsUcDef,
    ClosePolisUcDef,
    SetPolisKindUcDef,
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
 * регистрации и выбора хозяина. Подпись называет продукт — граф приложения
 * пишет лишь «внешний модуль».
 */
export const ExternalPolisModuleDef = ModuleDef.define({
  name: PolisModuleDef.name,
  label: 'Полис (open-polis)',
  description:
    'Компания, проект-полис или подразделение: внутри кого стоит, руководитель, организаторы, члены, голос и путь к нему, участники и набор, приложение-хозяин — прочитать и изменить от имени человека, право проверяет open-polis. Завести можно полис внутри другого, а войти в него организатором — из полиса уровнем выше; компанию, что стоит сама, регистрируют и приложение-хозяина меняют только там.',
  external: true,
  dependsOn: [],
  aggregates: [PolisArDef],
  useCases: [
    ExternalFoundPolisUcDef,
    SetVoicePathUcDef,
    RenamePolisUcDef,
    DescribePolisUcDef,
    ExternalAcceptMemberUcDef,
    GrantVoiceUcDef,
    RevokeVoiceUcDef,
    ExcludeMemberUcDef,
    LeavePolisUcDef,
    AddOrganizerUcDef,
    EnterPolisUcDef,
    RemoveOrganizerUcDef,
    ChangeLeaderUcDef,
    OpenEnrollmentUcDef,
    CloseEnrollmentUcDef,
    JoinPolisUcDef,
    ExternalAddParticipantUcDef,
    EndParticipationUcDef,
    LeaveParticipationUcDef,
    SetOutcomeUcDef,
    CorrectBasisUcDef,
    ExternalGetPolisUcDef,
    ExternalGetParticipantsUcDef,
    ExternalListPersonParticipationsUcDef,
    ExternalListPolisesUcDef,
  ],
  reactions: [],
  jobs: [],
});
