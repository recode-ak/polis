import {
  PolisAr,
  type PolisModuleDef,
  RegisterPolisUcDef,
} from '@polis/domain/polis';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';

type Input = ParsedInputOf<typeof RegisterPolisUcDef>;

/** Контекст правила `nameFree`. */
type Loaded = { readonly name: string; readonly others: readonly PolisAr[] };

export class RegisterPolisUc extends UseCaseFromDef<
  typeof RegisterPolisUcDef,
  PolisDeps,
  Loaded
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(RegisterPolisUcDef, deps, module);
  }

  protected async load({ name }: Input) {
    return ok({ name, others: await this.resolve.polisRepo.findAll() });
  }

  protected async execute(
    { name, description }: Input,
    _: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const leaderId = this.subject(caller).uuid;
    const created = PolisAr.create(
      { uuid: crypto.randomUUID(), name, description, leaderId },
      this.now(),
    );
    if (!created.ok) return created;
    uow.register(created.value, this.resolve.polisRepo);
    return ok({ polisId: created.value.uuid });
  }
}
