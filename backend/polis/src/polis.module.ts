import type { RecordLog } from '@polis/be-app';
import { PolisModuleDef } from '@polis/domain/polis';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import type { PolisRepo } from './polis/polis.repo';
import { AcceptMemberUc } from './polis/uc/accept-member.uc';
import { AddOrganizerUc } from './polis/uc/add-organizer.uc';
import { AddParticipantUc } from './polis/uc/add-participant.uc';
import { ChangeLeaderUc } from './polis/uc/change-leader.uc';
import { CloseEnrollmentUc } from './polis/uc/close-enrollment.uc';
import { ClosePolisUc } from './polis/uc/close-polis.uc';
import { CorrectBasisUc } from './polis/uc/correct-basis.uc';
import { DescribePolisUc } from './polis/uc/describe-polis.uc';
import { EndParticipationUc } from './polis/uc/end-participation.uc';
import { EnterPolisUc } from './polis/uc/enter-polis.uc';
import { ExcludeMemberUc } from './polis/uc/exclude-member.uc';
import { FoundPolisUc } from './polis/uc/found-polis.uc';
import { GetParticipantsUc } from './polis/uc/get-participants.uc';
import { GetPolisUc } from './polis/uc/get-polis.uc';
import { GrantVoiceUc } from './polis/uc/grant-voice.uc';
import { JoinPolisUc } from './polis/uc/join-polis.uc';
import { LeaveParticipationUc } from './polis/uc/leave-participation.uc';
import { LeavePolisUc } from './polis/uc/leave-polis.uc';
import { ListPersonParticipationsUc } from './polis/uc/list-person-participations.uc';
import { ListPolisesUc } from './polis/uc/list-polises.uc';
import { OpenEnrollmentUc } from './polis/uc/open-enrollment.uc';
import { RegisterPolisUc } from './polis/uc/register-polis.uc';
import { RemoveOrganizerUc } from './polis/uc/remove-organizer.uc';
import { RenamePolisUc } from './polis/uc/rename-polis.uc';
import { RevokeVoiceUc } from './polis/uc/revoke-voice.uc';
import { SetOutcomeUc } from './polis/uc/set-outcome.uc';
import { SetOwnerAppUc } from './polis/uc/set-owner-app.uc';
import { SetPolisKindUc } from './polis/uc/set-polis-kind.uc';
import { SetVoicePathUc } from './polis/uc/set-voice-path.uc';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`), репозитории и события. */
export type PolisDeps = ModuleDeps & {
  readonly polisRepo: PolisRepo;
  readonly records: RecordLog;
  // gen:deps
};

/** Карта «Def → класс» модуля polis (API-05). */
export const polisMap = {
  useCases: {
    registerPolis: RegisterPolisUc,
    foundPolis: FoundPolisUc,
    setVoicePath: SetVoicePathUc,
    renamePolis: RenamePolisUc,
    describePolis: DescribePolisUc,
    acceptMember: AcceptMemberUc,
    grantVoice: GrantVoiceUc,
    revokeVoice: RevokeVoiceUc,
    excludeMember: ExcludeMemberUc,
    leavePolis: LeavePolisUc,
    addOrganizer: AddOrganizerUc,
    enterPolis: EnterPolisUc,
    removeOrganizer: RemoveOrganizerUc,
    changeLeader: ChangeLeaderUc,
    setOwnerApp: SetOwnerAppUc,
    openEnrollment: OpenEnrollmentUc,
    closeEnrollment: CloseEnrollmentUc,
    joinPolis: JoinPolisUc,
    addParticipant: AddParticipantUc,
    endParticipation: EndParticipationUc,
    leaveParticipation: LeaveParticipationUc,
    setOutcome: SetOutcomeUc,
    correctBasis: CorrectBasisUc,
    listPolises: ListPolisesUc,
    getPolis: GetPolisUc,
    getParticipants: GetParticipantsUc,
    listPersonParticipations: ListPersonParticipationsUc,
    closePolis: ClosePolisUc,
    setPolisKind: SetPolisKindUc,
    // gen:defs:useCases
  },
  reactions: {
    // gen:defs:reactions
  },
  jobs: {
    // gen:defs:jobs
  },
} satisfies ModuleMap<typeof PolisModuleDef, PolisDeps, Identified>;

/** Модуль polis с зависимостями — для сборки приложения. */
export function createPolisModule(deps: PolisDeps) {
  return new ModuleFromDef<typeof PolisModuleDef, PolisDeps, Identified>(
    PolisModuleDef,
    polisMap,
    deps,
  );
}
