import {
  GetParticipantsUcDef,
  type PolisAr,
  PolisErrors,
  type PolisModuleDef,
} from '@polis/domain/polis';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';

type Input = ParsedInputOf<typeof GetParticipantsUcDef>;
type Loaded = { readonly polis: PolisAr };
type Fetched = { readonly names: PeopleNames };

export class GetParticipantsUc extends UseCaseFromDef<
  typeof GetParticipantsUcDef,
  PolisDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(GetParticipantsUcDef, deps, module);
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
    const people = polis
      .participants()
      .flatMap(({ personId, outcome }) =>
        outcome?.by ? [personId, outcome.by] : [personId],
      );
    const userIds = [...new Set(people)];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    return PeopleAnswer.names(res);
  }

  protected async execute(_input: Input, { polis, names }: Loaded & Fetched) {
    const participants = polis
      .participants()
      .map(({ personId, periods, outcome }) => ({
        person: names.person(personId),
        periods: [...periods],
        ...(outcome && {
          outcome: {
            ...outcome,
            by: outcome.by === undefined ? undefined : names.person(outcome.by),
          },
        }),
      }));
    return ok({ participants });
  }
}
