import {
  AcceptMemberUcDef,
  type PolisAr,
  PolisErrors,
  type PolisModuleDef,
} from '@polis/domain/polis';
import { GetPeopleUcDef, type People } from '@polis/domain/users/contract';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';

type Input = ParsedInputOf<typeof AcceptMemberUcDef>;

/** Контекст права `canLead`. */
type Loaded = { readonly polis: PolisAr };

/** Контекст правила `personKnown`: ответ справочника о том, кого принимают. */
type Fetched = Pick<People, 'unknown'>;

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

  protected async load({ polisId }: Input) {
    const polis = await this.resolve.polisRepo.findById(polisId);
    return polis ? ok({ polis }) : PolisErrors.NOT_FOUND.err({ polisId });
  }

  protected override async fetch(
    { personId }: Input,
    _loaded: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const personIds = [personId];
    const res = await this.call(GetPeopleUcDef, { personIds }, caller, trace);
    return res.ok ? ok({ unknown: res.value.unknown }) : res;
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
