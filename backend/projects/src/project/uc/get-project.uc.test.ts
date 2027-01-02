import { beforeEach, describe, expect, it } from 'bun:test';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
import { NO_STAGES } from '@polis/domain/projects';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { CoreErrors, GuestCaller, ok } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { GetProjectUc } from './get-project.uc';
import {
  ALIEN,
  GULNARA,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  PROJECT,
  ProjectUcStand,
  T0,
  T1,
  TEAM,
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

/** Принимающий назван раньше. */
const name = (acceptorId: string) =>
  stand.given((p) => p.assignAcceptor({ acceptorId, reason }, LEADER, T0));

const leader = { personId: LEADER, name: 'Нурболат' };
const reason = 'Её слово решает';
const vera = { personId: VERA, name: 'Вера' };
const oleg = { personId: OLEG, name: 'Олег' };

describe('GetProjectUc', () => {
  it('гость видит проект целиком: люди — с именами, компания — тоже', async () => {
    stand.seed({ customer: 'Мастерские' });

    expect(expectOk(await get())).toEqual({
      projectId: PROJECT,
      polis: { polisId: POLIS, name: 'u7-dev', kind: 'company' },
      name: 'open-polis',
      result: 'Любая компания живёт полисом',
      since: T0,
      customer: 'Мастерские',
      manager: vera,
      managerLeft: false,
      state: 'open',
      dueMoves: 0,
      // Для прежних тегов: всегда пусто.
      ...NO_STAGES,
    });
  });

  it('чего нет, того нет и в ответе: срок, заказчик, закрытие', async () => {
    stand.seed();
    const project = JSON.parse(JSON.stringify(expectOk(await get())));
    const own = ['due', 'firstDue', 'customer', 'closed', 'resultChangedAt'];
    for (const field of own) expect(project).not.toHaveProperty(field);
  });

  it('правленый и остановленный: первый срок, кто закрыл и почему', async () => {
    stand.seed();
    for (const due of ['2027-05-01', '2027-06-01']) {
      const said = { due, result: `К ${due}`, reason: 'так' };
      stand.given((p) => p.changeDetails(said, LEADER, T0));
    }
    stand.given((p) => p.stop('Нет денег', LEADER, T1));

    expect(expectOk(await get())).toMatchObject({
      result: 'К 2027-06-01',
      resultChangedAt: T0,
      due: '2027-06-01',
      firstDue: '2027-05-01',
      dueMoves: 1,
      state: 'stopped',
      closed: { by: leader, at: T1, reason: { text: 'Нет денег', at: T1 } },
    });
  });

  it('отменённое и закрытое словами: признак и что приняли', async () => {
    stand.seed();
    stand.given((p) => p.cancel('Дубль', LEADER, T1));
    expect(expectOk(await get())).toMatchObject({ state: 'stopped' });
    expect(expectOk(await get()).closed).toStrictEqual({
      ...{ by: leader, at: T1, cancelled: true },
      reason: { text: 'Дубль', at: T1 },
    });

    stand.seed();
    stand.given((p) => p.complete(LEADER, T1, 'Сайт открыт'));
    expect(expectOk(await get()).closed).toStrictEqual({
      ...{ by: leader, at: T1, words: { text: 'Сайт открыт', at: T1 } },
    });
  });

  it('руководитель проекта вышел из компании — это видно', async () => {
    stand.seed();
    stand.members(LEADER);
    const { manager, managerLeft } = expectOk(await get());
    expect([manager, managerLeft]).toEqual([vera, true]);
  });

  it('соседей спрашивает по разу: о компании проекта, её участниках и о тех, кого назовёт', async () => {
    stand.seed();
    name(GULNARA);
    stand.given((p) => p.stop('так', LEADER, T1));
    stand.participants({ [POLIS]: [GULNARA] });
    const asked: string[] = [];
    stand.users.answer(GetUsersByIdsUcDef, ({ userIds }) => {
      asked.push(...userIds);
      return ok({ users: [], unavailable: [] });
    });

    const { manager, acceptor } = expectOk(await get());

    expect(manager).toEqual({ personId: VERA });
    expect(acceptor).toEqual({ personId: GULNARA });
    expect(new Set(asked)).toEqual(new Set([VERA, GULNARA, LEADER]));
    expect(stand.users.received).toHaveLength(1);
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS, nested: true },
      { polisId: POLIS },
    ]);
  });

  it('принимающий назван — с именем', async () => {
    stand.seed();
    expect(expectOk(await get()).acceptor).toBeUndefined();
    name(GULNARA);
    stand.participants({ [POLIS]: [GULNARA] });
    const gulnara = { personId: GULNARA, name: 'Гульнара' };
    const { acceptor, ...rest } = expectOk(await get());
    expect(acceptor).toEqual(gulnara);
    expect(rest).not.toHaveProperty('acceptorId');
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const missing = expectErr(await get({ projectId }), 'PROJECT_NOT_FOUND');
    expect(missing.payload).toEqual({ projectId });
  });

  it('сервис людей молчит — проект без имён, а не отказ', async () => {
    stand.seed();
    stand.given((p) => p.stop('так', LEADER, T1));
    stand.silence();
    const { polis, manager, closed } = expectOk(await get());
    expect(polis).toEqual({ polisId: POLIS, name: 'u7-dev', kind: 'company' });
    expect(manager).toStrictEqual({ personId: VERA });
    expect(closed?.by).toStrictEqual({ personId: LEADER });
  });

  it('«Полис» или сервис людей сломался — его отказ как есть', async () => {
    const failed = () => CoreErrors.SERVER_INTERNAL.err();
    stand.seed();
    stand.users.answer(GetUsersByIdsUcDef, failed);
    expectErr(await get(), 'SERVER_INTERNAL');
    stand = new ProjectUcStand();
    stand.seed();
    stand.polis.answer(GetPolisUcDef, failed);
    uc = new GetProjectUc(stand.deps, stand.module);
    expectErr(await get(), 'SERVER_INTERNAL');
    expect(stand.users.received).toEqual([]);
  });
});

describe('GetProjectUc: на месте ли принимающий', () => {
  const left = async () => expectOk(await get()).acceptorLeft;

  it('не назван — поля нет, и об участниках не спрашивают', async () => {
    stand.seed();
    expect(await left()).toBeUndefined();
    expect(stand.polis.received).toHaveLength(1);
  });

  it('участник цели: на месте, ушёл — и у закрытой', async () => {
    stand.seed();
    name(GULNARA);
    stand.participants({ [POLIS]: [OLEG, GULNARA] });
    expect(await left()).toBe(false);
    stand.participants({ [POLIS]: [OLEG], [TEAM]: [GULNARA] });
    expect(await left()).toBe(true);
    stand.given((p) => p.stop('так', LEADER, T1));
    expect(await left()).toBe(true);
  });

  it('организатор — на месте; остался просто членом — вправе уже не он', async () => {
    stand.seed();
    stand.participants({});
    name(MARAT);
    expect(await left()).toBe(false);
    name(OLEG);
    expect(await left()).toBe(true);
  });

  it('у проекта спрашивают о людях его полиса, а не того, где он стоит', async () => {
    stand.seed({ ownPolisId: TEAM });
    stand.team();
    stand.participants({ [POLIS]: [OLEG], [TEAM]: [GULNARA] });
    const seen: unknown[] = [];
    for (const personId of [GULNARA, ALIEN, OLEG, MARAT]) {
      name(personId);
      seen.push(await left());
    }
    expect(seen).toEqual([false, false, true, true]);
  });

  it('«Полис» об участниках не ответил — его отказ как есть', async () => {
    stand.seed();
    name(GULNARA);
    // Не SERVER_INTERNAL: им кончилось бы и падение самой операции.
    stand.polis.answer(GetParticipantsUcDef, () =>
      CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'polis' }),
    );
    expectErr(await get(), 'SERVICE_UNAVAILABLE');
  });
});

describe('GetProjectUc: проект со своим полисом', () => {
  it('ведёт его руководитель полиса; полис, где он стоит, — прежним полем', async () => {
    stand.seed({ ownPolisId: TEAM });
    stand.team(testUuid('stranger'));

    expect(expectOk(await get())).toMatchObject({
      polis: { polisId: POLIS, name: 'u7-dev', kind: 'company' },
      ownPolisId: TEAM,
      manager: { personId: testUuid('stranger'), name: 'Ведущая' },
      managerLeft: false,
    });
    expect(stand.polis.received).toHaveLength(1);
  });

  it('цель в «Текущих» — current, и у закрытой; в «Делах» поля нет', async () => {
    stand.seed();
    expect(expectOk(await get()).current).toBeUndefined();
    stand.given((p) => p.move(true, LEADER, T0));
    expect(expectOk(await get()).current).toBe(true);
    stand.given((p) => p.stop('так', LEADER, T0));
    expect(expectOk(await get())).toMatchObject({
      ...{ current: true, state: 'stopped' },
    });
  });

  it('у цели своего полиса нет', async () => {
    stand.seed();
    stand.team();
    expect(expectOk(await get()).ownPolisId).toBeUndefined();
  });
});
