import { type AppsModuleDef, ListAppsUcDef } from '@polis/domain/apps';
import { APPS } from '@polis/kernel';
import { ok } from 'dmg-core';
import { UseCaseFromDef } from 'dmg-core/app';
import type { AppsDeps } from '../../apps.module';

export class ListAppsUc extends UseCaseFromDef<
  typeof ListAppsUcDef,
  AppsDeps,
  object
> {
  constructor(deps: AppsDeps, module: typeof AppsModuleDef) {
    super(ListAppsUcDef, deps, module);
  }

  /** Грузить нечего: список в коде. */
  protected async load() {
    return ok({});
  }

  protected async execute() {
    return ok({ apps: APPS });
  }
}
