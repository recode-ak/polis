import {
  type ArtifactsModuleDef,
  GetLiveWorkUcDef,
  liveWork,
  type SessionAr,
} from '@polis/domain/artifacts';
import { ok } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { ArtifactsDeps } from '../../artifacts.module';

type Input = ParsedInputOf<typeof GetLiveWorkUcDef>;
type Loaded = { readonly sessions: readonly SessionAr[] };

export class GetLiveWorkUc extends UseCaseFromDef<
  typeof GetLiveWorkUcDef,
  ArtifactsDeps,
  Loaded
> {
  constructor(deps: ArtifactsDeps, module: typeof ArtifactsModuleDef) {
    super(GetLiveWorkUcDef, deps, module);
  }

  protected async load({ projectId }: Input) {
    const { sessionRepo } = this.resolve;
    return ok({ sessions: await sessionRepo.findInFlight(projectId) });
  }

  protected async execute({ projectId }: Input, { sessions }: Loaded) {
    return ok(liveWork(sessions, projectId, this.now()));
  }
}
