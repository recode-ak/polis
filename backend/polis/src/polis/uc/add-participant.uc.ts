import {
  AddParticipantUcDef,
  PolisErrors,
  type PolisModuleDef,
} from '@polis/domain/polis';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { type Happened, PeopleAnswer } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';
import { checkAlone, type LedPolis, ownerAlone } from '../led-polis';

type Input = ParsedInputOf<typeof AddParticipantUcDef>;

/** Контекст права `canOrganize` и правил `sentByOwner` и `ownerNamed`. */
type Loaded = LedPolis & { readonly happened?: Happened };

/** Контекст правила `personKnown`: незнакомый сервису людей, если он такой. */
type Fetched = { readonly unknown: string[] };

export class AddParticipantUc extends UseCaseFromDef<
  typeof AddParticipantUcDef,
  PolisDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(AddParticipantUcDef, deps, module);
  }

  protected async load(
    { polisId, happened }: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    const polis = await this.resolve.polisRepo.findById(polisId);
    return polis
      ? ok({ polis, app: trace.channel?.name, happened })
      : PolisErrors.NOT_FOUND.err({ polisId });
  }

  /** Без человека — только хозяин; человека проверяет право. */
  protected override checkPolicy(led: Loaded, caller: Caller<Identified>) {
    return caller.person() === undefined
      ? checkAlone(led, caller)
      : super.checkPolicy(led, caller);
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
    { polisId: _, periodId = crypto.randomUUID(), ...said }: Input,
    led: Loaded & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const { polis } = led;
    const by = ownerAlone(led, caller) ?? this.subject(caller).uuid;
    const added = { ...said, periodId };
    const res = polis.addParticipant(added, by, this.now());
    if (!res.ok) return res;
    uow.register(polis, this.resolve.polisRepo);
    return ok({ periodId });
  }
}
