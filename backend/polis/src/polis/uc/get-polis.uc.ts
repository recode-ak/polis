import {
  GetPolisUcDef,
  type PolisAr,
  PolisErrors,
  type PolisModuleDef,
} from '@polis/domain/polis';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';

type Input = ParsedInputOf<typeof GetPolisUcDef>;
type Loaded = { readonly polis: PolisAr };
type Fetched = { readonly names: PeopleNames };

export class GetPolisUc extends UseCaseFromDef<
  typeof GetPolisUcDef,
  PolisDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(GetPolisUcDef, deps, module);
  }

  /** Компанию называют идентификатором или именем — вход несёт одно из двух. */
  protected async load(input: Input) {
    const { polisRepo } = this.resolve;
    const polis = await ('polisId' in input
      ? polisRepo.findById(input.polisId)
      : polisRepo.findByName(input.name));
    return polis ? ok({ polis }) : PolisErrors.NOT_FOUND.err(input);
  }

  protected override async fetch(
    _input: Input,
    { polis }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const { leaderId, members } = polis.details();
    const userIds = [leaderId, ...members.map(({ personId }) => personId)];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    return PeopleAnswer.names(res);
  }

  protected async execute(_input: Input, { polis, names }: Loaded & Fetched) {
    const { leaderId, members, ...details } = polis.details();
    return ok({
      ...details,
      leader: names.person(leaderId),
      members: members.map(({ personId, ...member }) => ({
        ...member,
        person: names.person(personId),
      })),
    });
  }
}
