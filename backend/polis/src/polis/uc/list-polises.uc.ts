import {
  ListPolisesUcDef,
  type PolisAr,
  type PolisModuleDef,
} from '@polis/domain/polis';
import { GetPeopleUcDef } from '@polis/domain/users/contract';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';
import { PeopleNames } from '../people-names';

type Loaded = { readonly polises: readonly PolisAr[] };
type Fetched = { readonly names: PeopleNames };

export class ListPolisesUc extends UseCaseFromDef<
  typeof ListPolisesUcDef,
  PolisDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(ListPolisesUcDef, deps, module);
  }

  protected async load() {
    return ok({ polises: await this.resolve.polisRepo.findAll() });
  }

  protected override async fetch(
    _input: unknown,
    { polises }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const personIds = polises.map((polis) => polis.summary().leaderId);
    const res = await this.call(GetPeopleUcDef, { personIds }, caller, trace);
    return res.ok ? ok({ names: new PeopleNames(res.value) }) : res;
  }

  protected async execute(
    _input: unknown,
    { polises, names }: Loaded & Fetched,
  ) {
    return ok(
      polises.map((polis) => {
        const { leaderId, ...summary } = polis.summary();
        return { ...summary, leader: names.person(leaderId) };
      }),
    );
  }
}
