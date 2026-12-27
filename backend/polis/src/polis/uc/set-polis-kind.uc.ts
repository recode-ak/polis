import {
  type PolisAr,
  PolisErrors,
  type PolisModuleDef,
  SetPolisKindUcDef,
} from '@polis/domain/polis';
import { type Caller, err, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';

type Input = ParsedInputOf<typeof SetPolisKindUcDef>;

type Loaded = { readonly polis: PolisAr; readonly parent: PolisAr };

export class SetPolisKindUc extends UseCaseFromDef<
  typeof SetPolisKindUcDef,
  PolisDeps,
  Loaded
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(SetPolisKindUcDef, deps, module);
  }

  protected async load({ polisId }: Input) {
    const all = await this.resolve.polisRepo.findAll();
    const byId = (id?: string) => all.find(({ uuid }) => uuid === id);
    const polis = byId(polisId);
    // Родитель есть всегда: без него «Проекты» отказали раньше.
    const parent = byId(polis?.parentId);
    return polis && parent
      ? ok({ polis, parent })
      : PolisErrors.NOT_FOUND.err({ polisId });
  }

  protected async execute(
    { kind, basis }: Input,
    { polis, parent }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const res = polis.changeKind({ kind, basis, parent }, by, this.now());
    if (!res.ok) {
      const { error } = res;
      const isSame = error.code === 'POLIS_KIND_SAME';
      return isSame ? ok({ changed: false }) : err(error);
    }
    uow.register(polis, this.resolve.polisRepo);
    return ok({ changed: true });
  }
}
