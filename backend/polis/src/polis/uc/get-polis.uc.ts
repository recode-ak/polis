import {
  GetPolisUcDef,
  type PolisAr,
  PolisBranch,
  PolisErrors,
  type PolisMember,
  type PolisModuleDef,
} from '@polis/domain/polis';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';

type Input = ParsedInputOf<typeof GetPolisUcDef>;
type Loaded = { readonly polis: PolisAr; readonly all: readonly PolisAr[] };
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

  /** Полис называют идентификатором или именем — вход несёт одно из двух. */
  protected async load(input: Input) {
    const { polisRepo } = this.resolve;
    const all = await polisRepo.findAll();
    if ('polisId' in input) {
      const { polisId } = input;
      const polis = all.find(({ uuid }) => uuid === polisId);
      return polis
        ? ok({ polis, all })
        : PolisErrors.NOT_FOUND.err({ polisId });
    }
    const { name } = input;
    const polis = await polisRepo.findByName(name);
    return polis ? ok({ polis, all }) : PolisErrors.NOT_FOUND.err({ name });
  }

  protected override async fetch(
    input: Input,
    loaded: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const { leaderId, members } = loaded.polis.details();
    const inside = GetPolisUc.inside(input, loaded);
    const people = [members, ...inside.map(({ members = [] }) => members)];
    const memberIds = people.flat().map(({ personId }) => personId);
    const userIds = [leaderId, ...memberIds];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    return PeopleAnswer.names(res);
  }

  protected async execute(input: Input, loaded: Loaded & Fetched) {
    const { polis, all, names } = loaded;
    const { leaderId, parentId, members, ...details } = polis.details();
    const parent = all.find(({ uuid }) => uuid === parentId);
    const named = (list: readonly PolisMember[]) =>
      list.map(({ personId, ...member }) => ({
        ...member,
        person: names.person(personId),
      }));
    return ok({
      ...details,
      ...(parent && {
        parent: { polisId: parent.uuid, name: parent.details().name },
      }),
      leader: names.person(leaderId),
      members: named(members),
      ...new PolisBranch(all).lists(polis),
      inside: GetPolisUc.inside(input, loaded).map(
        ({ leaderId, members, ...head }) => ({
          ...head,
          ...(leaderId && { leader: names.person(leaderId) }),
          ...(members && { members: named(members) }),
        }),
      ),
    });
  }

  private static inside({ nested = false }: Input, { polis, all }: Loaded) {
    return new PolisBranch(all).inside(polis.uuid, nested);
  }
}
