import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef } from '@polis/domain/polis/contract';
import { GetPeopleUcDef } from '@polis/domain/users/contract';
import { CoreErrors, GuestCaller, ok } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { GetProjectUc } from './get-project.uc';
import {
  LEADER,
  noField,
  POLIS,
  PROJECT,
  ProjectUcStand,
  T0,
  VERA,
} from './project-uc.fixture';

let stand: ProjectUcStand;
let uc: GetProjectUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new GetProjectUc(stand.deps, stand.module);
});

const get = (input: object = {}) =>
  uc.handle({ projectId: PROJECT, ...input }, new GuestCaller(), TEST_TRACE);

const leader = { personId: LEADER, name: 'Нурболат' };
const vera = { personId: VERA, name: 'Вера' };

describe('GetProjectUc', () => {
  it('гость видит проект целиком: люди — с именами, компания — тоже', async () => {
    stand.seed('accepted', { customer: 'Мастерские' });

    expect(expectOk(await get())).toEqual({
      projectId: PROJECT,
      polis: { polisId: POLIS, name: 'u7-dev' },
      name: 'open-polis',
      result: 'Любая компания живёт полисом',
      since: T0,
      customer: 'Мастерские',
      manager: vera,
      managerLeft: false,
      progress: { accepted: 1, total: 1, submitted: 0, started: 0 },
      lastMoveAt: T0,
      lastAcceptedAt: T0,
      stages: [
        {
          stage: 1,
          name: 'Замысел',
          result: 'Текст',
          check: 'Прочесть',
          state: 'accepted',
          submission: {
            by: vera,
            at: T0,
            ready: { text: 'Текст готов', at: T0 },
            where: { text: 'docs/concept.md', at: T0 },
          },
          acceptance: {
            by: leader,
            at: T0,
            words: { text: 'да', at: T0 },
            basis: 'customer',
            customer: 'Мастерские',
          },
        },
      ],
    });
  });

  it('чего нет, того нет и в ответе: срок, заказчик, ход, сдача', async () => {
    stand.seed();
    const project = JSON.parse(JSON.stringify(expectOk(await get())));
    const own = ['due', 'customer', 'lastMoveAt', 'lastAcceptedAt'];
    for (const field of own) expect(project).not.toHaveProperty(field);
    for (const field of ['due', 'submission', 'acceptance']) {
      expect(project.stages[0]).not.toHaveProperty(field);
    }
  });

  it('ведущий вышел из компании — это видно', async () => {
    stand.seed();
    stand.members(LEADER);
    const { manager, managerLeft } = expectOk(await get());
    expect([manager, managerLeft]).toEqual([vera, true]);
  });

  it('соседей спрашивает по разу: о компании проекта и о тех, кого назовёт', async () => {
    stand.seed('accepted');
    const asked: string[] = [];
    stand.users.answer(GetPeopleUcDef, ({ personIds }) => {
      asked.push(...personIds);
      return ok({ people: [], unknown: [...personIds] });
    });

    const { manager } = expectOk(await get());

    expect(manager).toEqual({ personId: VERA });
    expect(new Set(asked)).toEqual(new Set([VERA, LEADER]));
    expect(stand.users.received).toHaveLength(1);
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
  });

  it('нет проекта — PROJECT_NOT_FOUND; лишнее поле — отказ', async () => {
    const projectId = testUuid('missing');
    const missing = expectErr(await get({ projectId }), 'PROJECT_NOT_FOUND');
    expect(missing.payload).toEqual({ projectId });
    const { extra, issue } = noField('at');
    const rejected = expectErr(await get(extra), 'INPUT_VALIDATION');
    expect(rejected.payload.issues).toEqual([issue]);
  });

  it('«Полис» или справочник не ответил — его отказ как есть', async () => {
    const failed = () => CoreErrors.SERVER_INTERNAL.err();
    stand.seed();
    stand.users.answer(GetPeopleUcDef, failed);
    expectErr(await get(), 'SERVER_INTERNAL');
    stand = new ProjectUcStand();
    stand.seed();
    stand.polis.answer(GetPolisUcDef, failed);
    uc = new GetProjectUc(stand.deps, stand.module);
    expectErr(await get(), 'SERVER_INTERNAL');
    expect(stand.users.received).toEqual([]);
  });
});
