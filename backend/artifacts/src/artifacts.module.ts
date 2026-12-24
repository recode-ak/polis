import { ArtifactsModuleDef } from '@polis/domain/artifacts';
import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import type { SessionRepo } from './session/session.repo';
import type { SessionReaders } from './session/session-reader';
import { AcceptSessionPartUc } from './session/uc/accept-session-part.uc';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`) + репозитории. */
export type ArtifactsDeps = ModuleDeps & {
  readonly sessionRepo: SessionRepo;
  readonly readers: SessionReaders;
  // gen:deps
};

/** Карта «Def → класс» модуля artifacts (API-05). */
export const artifactsMap = {
  useCases: {
    acceptSessionPart: AcceptSessionPartUc,
    // gen:defs:useCases
  },
  reactions: {
    // gen:defs:reactions
  },
  jobs: {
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
