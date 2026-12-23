import {
  ListPolisesUcDef,
  type PolisAr,
  type PolisModuleDef,
} from '@polis/domain/polis';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';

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
    const userIds = polises.map((polis) => polis.summary().leaderId);
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    return PeopleAnswer.names(res);
  }

  /** В хранилище записанная компания уходит в конец: порядок — по дню. */
  protected async execute(
    _input: unknown,
    { polises, names }: Loaded & Fetched,
  ) {
    return ok(
      polises
        .map((polis) => polis.summary())
        .toSorted((a, b) => a.since - b.since)
        .map(({ leaderId, ...summary }) => ({
          ...summary,
          leader: names.person(leaderId),
        })),
    );
  }
}
