import { describe, expect, it } from 'bun:test';
import { AppsModuleDef } from '@polis/domain/apps';
import { type Caller, GuestCaller, type Identified } from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  TEST_TRACE,
  testAppContext,
} from 'dmg-core/testing';
import { ListAppsUc } from './list-apps.uc';

const uc = new ListAppsUc(
  { app: testAppContext().app, facades: new ModuleFacades([]) },
  AppsModuleDef,
);
const guest: Caller<Identified> = new GuestCaller();

describe('listApps', () => {
  it('гость видит четыре приложения, у каждого имя и подпись', async () => {
    expect(expectOk(await uc.handle({}, guest, TEST_TRACE))).toEqual({
      apps: [
        { name: 'polis', label: 'Open Polis' },
        { name: 'open-users', label: 'Open Users' },
        { name: 'open-school', label: 'Open School' },
        { name: 'u7-dev', label: 'U7 Dev' },
      ],
    });
  });

  it('незнакомое поле входа — отказ', async () => {
    const input = { name: 'polis' };
    expectErr(await uc.handle(input, guest, TEST_TRACE), 'INPUT_VALIDATION');
  });
});
