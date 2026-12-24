import {
  type ArtifactsModuleDef,
  ConfirmRecordedUcDef,
  type SessionAr,
  SessionErrors,
} from '@polis/domain/artifacts';
import { ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ArtifactsDeps } from '../../artifacts.module';

type Input = ParsedInputOf<typeof ConfirmRecordedUcDef>;
type Loaded = { readonly session: SessionAr };

export class ConfirmRecordedUc extends UseCaseFromDef<
  typeof ConfirmRecordedUcDef,
  ArtifactsDeps,
  Loaded
> {
  constructor(deps: ArtifactsDeps, module: typeof ArtifactsModuleDef) {
    super(ConfirmRecordedUcDef, deps, module);
  }

  protected async load({ sessionId, workId }: Input) {
    const session = await this.resolve.sessionRepo.findById(sessionId);
    return session
      ? ok({ session })
      : SessionErrors.CHUNK_NOT_FOUND.err({ workId });
  }

  protected async execute(
    { workId }: Input,
    { session }: Loaded,
    uow: UnitOfWork,
  ) {
    const res = session.recorded(workId, this.now());
    if (!res.ok) return res;
    uow.register(session, this.resolve.sessionRepo);
    return ok({});
  }
}
