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

  protected async load({ projectIds }: Input) {
    const { sessionRepo } = this.resolve;
    return ok({ sessions: await sessionRepo.findInFlight(projectIds) });
  }

  protected async execute({ projectIds }: Input, { sessions }: Loaded) {
    return ok(liveWork(sessions, projectIds, this.now()));
  }
}
