import {
  GetPolisHistoryUcDef,
  type PolisAr,
  PolisErrors,
  type PolisModuleDef,
} from '@polis/domain/polis';
import { GetPeopleUcDef } from '@polis/domain/users/contract';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';
import { PeopleNames } from '../people-names';

type Input = ParsedInputOf<typeof GetPolisHistoryUcDef>;
type Loaded = { readonly polis: PolisAr };
type Fetched = { readonly names: PeopleNames };

export class GetPolisHistoryUc extends UseCaseFromDef<
  typeof GetPolisHistoryUcDef,
  PolisDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(GetPolisHistoryUcDef, deps, module);
  }

  protected async load({ polisId }: Input) {
    const polis = await this.resolve.polisRepo.findById(polisId);
    return polis ? ok({ polis }) : PolisErrors.NOT_FOUND.err({ polisId });
  }

  protected override async fetch(
    _input: Input,
    { polis }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const personIds = [...polis.peopleIds()];
    const res = await this.call(GetPeopleUcDef, { personIds }, caller, trace);
    return res.ok ? ok({ names: new PeopleNames(res.value) }) : res;
  }

  protected async execute(
    { personId }: Input,
    { polis, names }: Loaded & Fetched,
  ) {
    const records = polis
      .history(personId)
      .map(({ by, personId: about, ...record }) => ({
        ...record,
        by: names.person(by),
        person: about === undefined ? undefined : names.person(about),
      }));
    return ok({ records });
  }
}
