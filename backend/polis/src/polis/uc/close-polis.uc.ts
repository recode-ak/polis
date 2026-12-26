import {
  ClosePolisUcDef,
  type PolisAr,
  PolisClosing,
  PolisErrors,
  type PolisModuleDef,
} from '@polis/domain/polis';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { PolisDeps } from '../../polis.module';

type Input = ParsedInputOf<typeof ClosePolisUcDef>;

type Loaded = { readonly polis: PolisAr; readonly parent: PolisAr };

export class ClosePolisUc extends UseCaseFromDef<
  typeof ClosePolisUcDef,
  PolisDeps,
  Loaded
> {
  constructor(deps: PolisDeps, module: typeof PolisModuleDef) {
    super(ClosePolisUcDef, deps, module);
  }

  protected async load({ polisId }: Input) {
    const all = await this.resolve.polisRepo.findAll();
    const byId = (id?: string) => all.find(({ uuid }) => uuid === id);
    const polis = byId(polisId);
    // Родитель есть всегда: свой полис дела стоит внутри того, где само дело.
    const parent = byId(polis?.parentId);
    return polis && parent
      ? ok({ polis, parent })
      : PolisErrors.NOT_FOUND.err({ polisId });
  }

  protected async execute(
    { basis, happened }: Input,
    { polis, parent }: Loaded,
    uow: UnitOfWork,
    caller: Caller<Identified>,
  ) {
    const by = this.subject(caller).uuid;
    const closing = new PolisClosing(polis, parent);
    const res = closing.run(basis, by, this.now(), happened);
    if (!res.ok) return res;
    // Пишутся по порядку: сначала люди — в родителе, потом закрытие. Сбой между
    // ними оставит полис открытым, и повтор доведёт, не принимая дважды.
    // Упала запись событий — `moved` и `closed` повтор уже не добавит (И18, 202).
    uow.register(parent, this.resolve.polisRepo);
    uow.register(polis, this.resolve.polisRepo);
    return ok({ moved: [...res.value.moved] });
  }
}
