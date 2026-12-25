import {
  AcceptSessionPartUcDef,
  type ArtifactsModuleDef,
  ProjectDirs,
  SessionAr,
  SessionPart,
} from '@polis/domain/artifacts';
import { ListOpenProjectsUcDef } from '@polis/domain/projects/contract';
import { type Caller, type Identified, type OutputOf, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { ArtifactsDeps } from '../../artifacts.module';

type Input = ParsedInputOf<typeof AcceptSessionPartUcDef>;
/** Сессии ещё нет — эта часть у неё первая. */
type Loaded = { readonly known: SessionAr | undefined };
type Fetched = {
  readonly open: OutputOf<typeof ListOpenProjectsUcDef>;
};

export class AcceptSessionPartUc extends UseCaseFromDef<
  typeof AcceptSessionPartUcDef,
  ArtifactsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: ArtifactsDeps, module: typeof ArtifactsModuleDef) {
    super(AcceptSessionPartUcDef, deps, module);
  }

  protected async load({ agent, session }: Input, caller: Caller<Identified>) {
    const personId = this.subject(caller).uuid;
    const source = { personId, agent, session };
    return ok({ known: await this.resolve.sessionRepo.findBySource(source) });
  }

  protected override async fetch(
    _input: Input,
    _loaded: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const res = await this.call(ListOpenProjectsUcDef, {}, caller, trace);
    return res.ok ? ok({ open: res.value }) : res;
  }

  protected async execute(
    { agent, session, file, head, from, text, projects }: Input,
    { known, open }: Loaded & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const { sessionRepo, readers, openTurns } = this.resolve;
    const personId = this.subject(caller).uuid;
    const created = SessionAr.create(
      { uuid: crypto.randomUUID(), personId, agent, session },
      this.now(),
    );
    if (!created.ok) return created;
    const ar = known ?? created.value;

    const begun = openTurns.find(ar.source, file, ar.keptOf(file));
    const read = readers[agent].read(text, head);
    const dirs = new ProjectDirs(projects, open);
    const part = new SessionPart({
      ...{ agent, file, from, read, dirs },
      open: begun,
    });
    const holders = await sessionRepo.findByTurns(part.turnKeys());

    const res = ar.accept(part, holders, this.now());
    if (!res.ok) return res;
    uow.register(ar, sessionRepo);
    // До записи: сорвётся она — `kept` разойдутся, и память сама станет ничьей.
    openTurns.keep(ar.source, file, part.rest(res.value.kept));
    return ok({ ...res.value, unknown: [...part.unknown] });
  }
}
