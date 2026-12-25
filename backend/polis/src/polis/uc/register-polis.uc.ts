import {
  PolisAr,
  type PolisModuleDef,
  RegisterPolisUcDef,
} from '@polis/domain/polis';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';

type Input = ParsedInputOf<typeof RegisterPolisUcDef>;

/** Контекст правила `nameFree`: остальные — кто тоже стоит сам. */
type Loaded = { readonly name: string; readonly others: readonly PolisAr[] };

/** Контекст правила `personKnown`: названные, кого сервис людей не знает. */
type Fetched = { readonly unknown: string[] };

export class RegisterPolisUc extends UseCaseFromDef<
  typeof RegisterPolisUcDef,
  PolisDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(RegisterPolisUcDef, deps, module);
  }

  protected async load({ name }: Input) {
    const all = await this.resolve.polisRepo.findAll();
    const others = all.filter(({ parentId }) => parentId === undefined);
    return ok({ name, others });
  }

  protected override async fetch(
    { leaderId, organizerIds = [] }: Input,
    _loaded: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const userIds = [...new Set([leaderId, ...organizerIds])];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    return PeopleAnswer.unknown(userIds, res);
  }

  protected async execute(
    input: Input,
    _: Loaded & Fetched,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const created = PolisAr.create(
      { uuid: crypto.randomUUID(), ...input },
      this.subject(caller).uuid,
      this.now(),
    );
    if (!created.ok) return created;
    uow.register(created.value, this.resolve.polisRepo);
    return ok({ polisId: created.value.uuid });
  }
}
