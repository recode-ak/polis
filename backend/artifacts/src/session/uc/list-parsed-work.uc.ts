import {
  type ArtifactsModuleDef,
  ListParsedWorkUcDef,
  type SessionAr,
} from '@polis/domain/artifacts';
import { ok } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import type { ArtifactsDeps } from '../../artifacts.module';

type Input = ParsedInputOf<typeof ListParsedWorkUcDef>;
type Loaded = { readonly sessions: readonly SessionAr[] };

export class ListParsedWorkUc extends UseCaseFromDef<
  typeof ListParsedWorkUcDef,
  ArtifactsDeps,
  Loaded
> {
  constructor(deps: ArtifactsDeps, module: typeof ArtifactsModuleDef) {
    super(ListParsedWorkUcDef, deps, module);
  }

  protected async load() {
    return ok({ sessions: await this.resolve.sessionRepo.findUnrecorded() });
  }

  protected async execute(_input: Input, { sessions }: Loaded) {
    return ok(sessions.flatMap((session) => session.unrecorded()));
  }
}
