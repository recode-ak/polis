import {
  ListPersonParticipationsUcDef,
  type PolisAr,
  PolisErrors,
  type PolisModuleDef,
  type PolisParticipant,
} from '@polis/domain/polis';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, type Trace, UseCaseFromDef } from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';
import { participationView, signersOf } from '../participation-view';

type Input = ParsedInputOf<typeof ListPersonParticipationsUcDef>;
type Found = {
  readonly polis: PolisAr;
  readonly participation: PolisParticipant;
};
type Loaded = { readonly found: readonly Found[] };
type Fetched = { readonly names: PeopleNames };

/** Когда записан первый приход; период у участника есть всегда. */
const cameAt = ({ participation }: Found) =>
  participation.periods[0]?.came.at ?? 0;

/** В хранилище записанный полис уходит в конец: порядок — свой. */
const byFirstCame = (a: Found, b: Found) =>
  cameAt(a) - cameAt(b) || (a.polis.uuid < b.polis.uuid ? -1 : 1);

export class ListPersonParticipationsUc extends UseCaseFromDef<
  typeof ListPersonParticipationsUcDef,
  PolisDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(ListPersonParticipationsUcDef, deps, module);
  }

  /** Один проход: полисы лежат одним файлом, по одному его читали бы N раз. */
  protected async load({ personId, parentId }: Input) {
    const polises = await this.resolve.polisRepo.findAll();
    if (parentId && !polises.some(({ uuid }) => uuid === parentId)) {
      return PolisErrors.NOT_FOUND.err({ polisId: parentId });
    }
    const found = polises
      .filter((polis) => !parentId || polis.parentId === parentId)
      .flatMap((polis) => {
        const participation = polis.participation(personId);
        return participation ? [{ polis, participation }] : [];
      })
      .toSorted(byFirstCame);
    return ok({ found });
  }

  protected override async fetch(
    _input: Input,
    { found }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const people = found.flatMap(({ participation }) =>
      signersOf(participation),
    );
    const userIds = [...new Set(people)];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    return PeopleAnswer.names(res);
  }

  protected async execute(_input: Input, { found, names }: Loaded & Fetched) {
    return ok(
      found.map(({ polis, participation }) => {
        const { polisId, name, kind, parentId, closed } = polis.summary();
        return {
          polis: { polisId, name, kind, parentId, closed },
          ...participationView(participation, names),
        };
      }),
    );
  }
}
