import {
  type EditTrapUcDef,
  type FindTrapsUcDef,
  type RecordTrapUcDef,
  TrapsModuleDef,
} from '@polis/domain/traps';
import { GetUsersByIdsUcDef, UserModuleDef } from '@polis/domain/user/contract';
import {
  type Caller,
  GuestCaller,
  type Identified,
  type InputOf,
  ok,
  SystemCaller,
  UserCaller,
} from 'dmg-core';
import { ModuleFacades, Trace } from 'dmg-core/app';
import {
  expectOk,
  StubFacade,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import type { TrapsDeps } from '../../traps.module';
import { TrapRepoFake } from '../trap.repo.fake';
import { EditTrapUc } from './edit-trap.uc';
import { FindTrapsUc } from './find-traps.uc';
import { OpenTrapUc } from './open-trap.uc';
import { OutdateTrapUc } from './outdate-trap.uc';
import { RecordTrapUc } from './record-trap.uc';

export const ANNA = testUuid('anna');
export const OLEG = testUuid('oleg');
export const T0 = Date.UTC(2026, 11, 29, 9);
export const GUEST = new GuestCaller();
export const SYSTEM = new SystemCaller<Identified>({
  ...{ module: 'traps', kind: 'job', name: 'any' },
});
/** Выдуманный ключ: по виду — настоящий. */
export const KEY = `ghp_${'a1B2c3D4e5'.repeat(4)}`;

/** Ловушка про PATH: на ней и стоят примеры. */
export const BUN = {
  title: 'По ssh не находится bun',
  symptoms: ['bash: bun: command not found'],
  cause: 'ssh с командой не читает .bashrc',
  fix: 'export PATH="$HOME/.bun/bin:$PATH" перед командой',
};

const as = (uuid: string) => new UserCaller<Identified>({ uuid });
const trace = () => Trace.fromRequest({ requestId: crypto.randomUUID() });

/** Люди отвечают именем по id. */
export class TrapUcStand {
  readonly repo = new TrapRepoFake();
  readonly users = new StubFacade(UserModuleDef);
  readonly ctx = testAppContext({ at: T0 });
  readonly deps: TrapsDeps = {
    app: this.ctx.app,
    facades: new ModuleFacades([this.users]),
    trapRepo: this.repo,
  };

  constructor() {
    const names = new Map([
      [ANNA, 'Анна'],
      [OLEG, 'Олег'],
    ]);
    this.users.answer(GetUsersByIdsUcDef, ({ userIds }) => {
      const user = { telegramId: 1, createdAt: 0 };
      const users = userIds.map((uuid) => ({
        ...{ uuid, name: names.get(uuid) ?? '', ...user },
      }));
      return ok({ users, unavailable: [] }) as never;
    });
  }

  find(
    input: InputOf<typeof FindTrapsUcDef>,
    caller: Caller<Identified> = GUEST,
  ) {
    const uc = new FindTrapsUc(this.deps, TrapsModuleDef);
    return uc.handle(input, caller, trace());
  }

  open(no: string, caller: Caller<Identified> = as(ANNA)) {
    const uc = new OpenTrapUc(this.deps, TrapsModuleDef);
    return uc.handle({ no }, caller, trace());
  }

  record(
    over: Partial<InputOf<typeof RecordTrapUcDef>> = {},
    caller: Caller<Identified> = as(ANNA),
  ) {
    const uc = new RecordTrapUc(this.deps, TrapsModuleDef);
    return uc.handle({ ...BUN, ...over }, caller, trace());
  }

  /** Записанная — её номер. */
  async recorded(over: Partial<InputOf<typeof RecordTrapUcDef>> = {}) {
    return expectOk(await this.record(over)).no;
  }

  edit(input: InputOf<typeof EditTrapUcDef>, by = OLEG) {
    const uc = new EditTrapUc(this.deps, TrapsModuleDef);
    return uc.handle(input, as(by), trace());
  }

  outdate(no: string, why: string, by = OLEG) {
    const uc = new OutdateTrapUc(this.deps, TrapsModuleDef);
    return uc.handle({ no, why }, as(by), trace());
  }
}
