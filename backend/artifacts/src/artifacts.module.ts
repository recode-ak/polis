import { ArtifactsModuleDef } from '@polis/domain/artifacts';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import { ParseQuietSessionsJob } from './session/job/parse-quiet-sessions.job';
import type { LanguageModel } from './session/language-model';
import type { OpenTurns } from './session/open-turns';
import type { SessionRepo } from './session/session.repo';
import type { SessionReaders } from './session/session-reader';
import { AcceptSessionPartUc } from './session/uc/accept-session-part.uc';
import { ConfirmRecordedUc } from './session/uc/confirm-recorded.uc';
import { EraseWordsUc } from './session/uc/erase-words.uc';
import { GetLiveWorkUc } from './session/uc/get-live-work.uc';
import { ListParsedWorkUc } from './session/uc/list-parsed-work.uc';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`) + репозитории. */
export type ArtifactsDeps = ModuleDeps & {
  readonly sessionRepo: SessionRepo;
  readonly readers: SessionReaders;
  readonly openTurns: OpenTurns;
  /** Кто говорит, что сделано. */
  readonly model: LanguageModel;
  // gen:deps
};

/** Карта «Def → класс» модуля artifacts (API-05). */
export const artifactsMap = {
  useCases: {
    acceptSessionPart: AcceptSessionPartUc,
    listParsedWork: ListParsedWorkUc,
    confirmRecorded: ConfirmRecordedUc,
    getLiveWork: GetLiveWorkUc,
    eraseWords: EraseWordsUc,
    // gen:defs:useCases
  },
  reactions: {
    // gen:defs:reactions
  },
  jobs: {
    parseQuietSessions: ParseQuietSessionsJob,
    // gen:defs:jobs
  },
} satisfies ModuleMap<typeof ArtifactsModuleDef, ArtifactsDeps, Identified>;

/** Модуль artifacts с зависимостями — для сборки приложения. */
export function createArtifactsModule(deps: ArtifactsDeps) {
  return new ModuleFromDef<
    typeof ArtifactsModuleDef,
    ArtifactsDeps,
    Identified
  >(ArtifactsModuleDef, artifactsMap, deps);
}
