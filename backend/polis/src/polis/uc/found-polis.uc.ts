import {
  FoundPolisUcDef,
  PolisAr,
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
import type { LedPolis } from '../led-polis';

type Input = ParsedInputOf<typeof FoundPolisUcDef>;

/**
 * Контекст права `canOrganize` и правил `idFree`, `sentByOwner`, `ownerNamed`, `placeAllowed`, `nameFree`:
 * `polis` — родитель, `others` — те, кто уже стоит внутри него.
 */
type Loaded = LedPolis & {
  /** Id от приложения: сверяют его со всеми полисами. */
  readonly id: string | undefined;
  readonly all: readonly PolisAr[];
  readonly kind: Input['kind'];
  readonly name: string;
  readonly others: readonly PolisAr[];
  readonly happened?: Happened;
};

/** Контекст правил `idFree` и `personKnown`. */
type Fetched = {
  /** По id от приложения уже есть история — у полиса или у проекта. */
  readonly recorded: boolean;
  /** Названные, кого сервис людей не знает. */
  readonly unknown: string[];
};

export class FoundPolisUc extends UseCaseFromDef<
  typeof FoundPolisUcDef,
  PolisDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(FoundPolisUcDef, deps, module);
  }

  protected async load(
    { parentId, polisId, kind, name, happened }: Input,
    _caller: Caller<Identified>,
    trace: Trace,
  ) {
    const all = await this.resolve.polisRepo.findAll();
    const polis = all.find(({ uuid }) => uuid === parentId);
    if (!polis) return PolisErrors.NOT_FOUND.err({ polisId: parentId });
    const others = all.filter((other) => other.parentId === parentId);
    return ok({
      polis,
      app: trace.channel?.name,
      id: polisId,
      all,
      kind,
      name,
      others,
      happened,
    });
  }

  protected override async fetch(
    { polisId, leaderId, organizerIds = [] }: Input,
    _loaded: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const userIds = [...new Set([leaderId, ...organizerIds])];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    const people = PeopleAnswer.unknown(userIds, res);
    if (!people.ok) return people;
    const records = polisId ? await this.resolve.records.of(polisId) : [];
    return ok({ ...people.value, recorded: records.length > 0 });
  }

  protected async execute(
    { parentId, polisId, kind, ...input }: Input,
    { polis }: Loaded & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const parent = { polisId: parentId, name: polis.details().name };
    const created = PolisAr.create(
      {
        uuid: polisId ?? crypto.randomUUID(),
        ...input,
        place: { kind, parent },
      },
      this.subject(caller).uuid,
      this.now(),
    );
    if (!created.ok) return created;
    uow.register(created.value, this.resolve.polisRepo);
    return ok({ polisId: created.value.uuid });
  }
}
