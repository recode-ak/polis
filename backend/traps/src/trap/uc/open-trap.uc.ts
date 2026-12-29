import {
  OpenTrapUcDef,
  type TrapAr,
  TrapErrors,
  type TrapsModuleDef,
} from '@polis/domain/traps';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer, type PeopleNames } from '@polis/kernel';
import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import type { TrapsDeps } from '../../traps.module';

type Input = ParsedInputOf<typeof OpenTrapUcDef>;
type Loaded = { readonly trap: TrapAr };
type Fetched = { readonly names: PeopleNames };

export class OpenTrapUc extends UseCaseFromDef<
  typeof OpenTrapUcDef,
  TrapsDeps,
  Loaded,
  Identified,
  Fetched
> {
  constructor(deps: TrapsDeps, module: typeof TrapsModuleDef) {
    super(OpenTrapUcDef, deps, module);
  }

  protected async load({ no }: Input) {
    const trap = await this.resolve.trapRepo.findByNo(no);
    return trap ? ok({ trap }) : TrapErrors.NOT_FOUND.err({ no });
  }

  protected override async fetch(
    _input: Input,
    { trap }: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const { recorded, edited, outdated } = trap.whole;
    const said = [recorded, edited, outdated].flatMap((one) => one?.by ?? []);
    const userIds = [...new Set(said)];
    const res = await this.call(GetUsersByIdsUcDef, { userIds }, caller, trace);
    return PeopleAnswer.names(res);
  }

  protected async execute(
    _input: Input,
    { trap, names }: Loaded & Fetched,
    uow: UnitOfWork,
  ) {
    const res = trap.open(this.now());
    if (!res.ok) return res;
    uow.register(trap, this.resolve.trapRepo);
    const { recorded, edited, outdated, opened, ...words } = trap.whole;
    const named = <T extends { readonly by: string }>(said: T) => ({
      ...said,
      by: names.person(said.by),
    });
    return ok({
      ...words,
      recorded: named(recorded),
      edited: edited && named(edited),
      outdated: outdated && named(outdated),
      opened: opened.count,
    });
  }
}
