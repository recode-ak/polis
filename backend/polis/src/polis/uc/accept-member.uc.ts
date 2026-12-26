import {
  AcceptMemberUcDef,
  PolisErrors,
  type PolisModuleDef,
} from '@polis/domain/polis';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';
import type { LedPolis } from '../led-polis';

type Input = ParsedInputOf<typeof AcceptMemberUcDef>;

/** Контекст права `canOrganize` и правила `sentByOwner`. */
type Loaded = LedPolis;

/** Контекст правила `personKnown`: незнакомый сервису людей, если он такой. */
type Fetched = { readonly unknown: string[] };

export class AcceptMemberUc extends UseCaseFromDef<
  typeof AcceptMemberUcDef,
  PolisDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(AcceptMemberUcDef, deps, module);
  }

  protected async load(
    { polisId }: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    const polis = await this.resolve.polisRepo.findById(polisId);
    return polis
      ? ok({ polis, app: trace.channel?.name })
      : PolisErrors.NOT_FOUND.err({ polisId });
  }

  protected override async fetch(
    { personId }: Input,
    _loaded: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const userIds = [personId];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    return PeopleAnswer.unknown(userIds, res);
  }

  protected async execute(
    { personId, voice, basis }: Input,
    { polis }: Loaded & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const res = polis.accept({ personId, voice, basis }, by, this.now());
    if (!res.ok) return res;
    uow.register(polis, this.resolve.polisRepo);
    return ok({});
  }
}
