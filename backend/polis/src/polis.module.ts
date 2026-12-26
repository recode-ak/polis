import type { RecordLog } from '@polis/be-app';
import { PolisModuleDef } from '@polis/domain/polis';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import type { PolisRepo } from './polis/polis.repo';
import { AcceptMemberUc } from './polis/uc/accept-member.uc';
import { AddOrganizerUc } from './polis/uc/add-organizer.uc';
import { ChangeLeaderUc } from './polis/uc/change-leader.uc';
import { CorrectBasisUc } from './polis/uc/correct-basis.uc';
import { DescribePolisUc } from './polis/uc/describe-polis.uc';
import { ExcludeMemberUc } from './polis/uc/exclude-member.uc';
import { FoundPolisUc } from './polis/uc/found-polis.uc';
import { GetPolisUc } from './polis/uc/get-polis.uc';
import { GrantVoiceUc } from './polis/uc/grant-voice.uc';
import { LeavePolisUc } from './polis/uc/leave-polis.uc';
import { ListPolisesUc } from './polis/uc/list-polises.uc';
import { RegisterPolisUc } from './polis/uc/register-polis.uc';
import { RemoveOrganizerUc } from './polis/uc/remove-organizer.uc';
import { RenamePolisUc } from './polis/uc/rename-polis.uc';
import { RevokeVoiceUc } from './polis/uc/revoke-voice.uc';
import { SetOwnerAppUc } from './polis/uc/set-owner-app.uc';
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
    removeOrganizer: RemoveOrganizerUc,
    changeLeader: ChangeLeaderUc,
    setOwnerApp: SetOwnerAppUc,
    correctBasis: CorrectBasisUc,
    listPolises: ListPolisesUc,
    getPolis: GetPolisUc,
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
