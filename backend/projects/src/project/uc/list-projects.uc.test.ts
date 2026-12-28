import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { CoreErrors, GuestCaller, ok } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { ListProjectsUc } from './list-projects.uc';
import {
  GULNARA,
  LEADER,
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
let uc: ListProjectsUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new ListProjectsUc(stand.deps, stand.module);
});

const list = (input: object = {}) =>
  uc.handle({ polisId: POLIS, ...input }, new GuestCaller(), TEST_TRACE);

const leader = { personId: LEADER, name: 'Нурболат' };
const vera = { personId: VERA, name: 'Вера' };
const oleg = { personId: OLEG, name: 'Олег' };
const reason = 'так';

const NO_PROGRESS = {
  accepted: 0,
  total: 0,
  submitted: 0,
  started: 0,
  addedAfterStart: 0,
  removed: 0,
  split: 0,
  dueMoves: 0,
};

describe('ListProjectsUc', () => {
  it('гость видит открытый и остановленный: ход, срок, кто ведёт и кто закрыл', async () => {
    stand.seed('started', { customer: 'Мастерские' });
    // Проект переносят дважды, стадию — раз: счёт у каждого свой.
    const again = { due: '2028-04-01', reason };
    for (const day of ['02-15', '03-01']) {
      const moved = { stage: 1, due: `2027-${day}`, reason };
      const changed = { due: `2028-${day}`, reason };
      stand.given(
        (p) => p.moveStageDue(moved, VERA, T0),
        (p) => p.changeDetails(changed, LEADER, T0),
      );
    }
    stand.given((p) => p.changeDetails(again, LEADER, T0));
    stand.seedOther({ at: T0 + 1 }, (p) => p.stop('Нет денег', LEADER, T1));

    expect(expectOk(await list())).toEqual([
      {
        projectId: PROJECT,
        name: 'open-polis',
        customer: 'Мастерские',
        manager: vera,
        managerLeft: false,
        state: 'open',
        due: '2028-04-01',
        firstDue: '2028-02-15',
        dueMoves: 2,
        progress: { ...NO_PROGRESS, total: 1, started: 1, dueMoves: 1 },
        nextDue: {
          stage: 1,
          name: 'Замысел',
          due: '2027-03-01',
          firstDue: '2027-02-15',
        },
        lastMoveAt: T0,
      },
      {
        projectId: testUuid('other-project'),
        name: 'open-school',
        manager: oleg,
        managerLeft: false,
        state: 'stopped',
        closed: { by: leader, at: T1, reason: { text: 'Нет денег', at: T1 } },
        dueMoves: 0,
        progress: NO_PROGRESS,
      },
    ]);
  });

  it('вложенной цели нет: в списке только верхние', async () => {
    const outer = stand.seed();
    const inner = stand.seedOther().snapshot();
    const nested = { goalId: outer.uuid, order: 1, step: 'next' } as const;
    stand.repo.seed({ ...inner, nested });

    const seen = expectOk(await list());
    expect(seen.map(({ projectId }) => projectId)).toEqual([PROJECT]);
  });

  it('отменённое, остановленное и закрытое словами различимы и в списке', async () => {
    const names = ['a', 'b', 'c'].map((id) => testUuid(id));
    const [a = '', b = '', c = ''] = names;
    stand.seedOther({ uuid: a, name: 'А', at: T0 }, (p) =>
      p.cancel('Дубль', LEADER, T1),
    );
    stand.seedOther({ uuid: b, name: 'Б', at: T0 + 1 }, (p) =>
      p.stop('Нет денег', LEADER, T1),
    );
    stand.seedOther({ uuid: c, name: 'В', at: T0 + 2 }, (p) =>
      p.complete(LEADER, T1, 'Сайт открыт'),
    );

    const seen = expectOk(await list()).map((one) => [one.state, one.closed]);
    const head = { by: leader, at: T1 };
    expect(seen).toStrictEqual([
      [
        'stopped',
        { ...head, cancelled: true, reason: { text: 'Дубль', at: T1 } },
      ],
      ['stopped', { ...head, reason: { text: 'Нет денег', at: T1 } }],
      ['completed', { ...head, words: { text: 'Сайт открыт', at: T1 } }],
    ]);
  });

  it('добавил мелочь, убрал трудное, закрыл выполненным — в списке это видно', async () => {
    stand.seed('submitted');
    const hard = { name: 'Трудное', result: 'Р', check: 'П' };
    const accepted = { stage: 1, words: 'да', basis: 'own' } as const;
    // Заведён, принята, последний ход и закрыт — в разные дни.
    stand.given(
      (p) => p.acceptStage(accepted, LEADER, T0 + 1),
      (p) => p.addStage(hard, VERA, T0 + 1),
      (p) => p.startStage(2, VERA, T0 + 2),
      (p) => p.removeStage({ stage: 2, reason }, VERA, T0 + 3),
      (p) => p.complete(LEADER, T1),
    );

    const [project] = expectOk(await list());

    expect(project?.closed).toEqual({ by: leader, at: T1 });
    expect(project?.lastAcceptedAt).toBe(T0 + 1);
    expect(project?.lastMoveAt).toBe(T0 + 2);
    expect(project?.progress).toEqual({
      ...NO_PROGRESS,
      accepted: 1,
      total: 1,
      removed: 1,
      addedAfterStart: 1,
    });
  });

  it('порядок — по заведению, хоть записали их не по порядку и в первый писали позже', async () => {
    stand.seedOther({ uuid: testUuid('c'), name: 'В', at: T0 + 2 });
    stand.seedOther({ uuid: testUuid('a'), name: 'А', at: T0 }, (p) =>
      p.assignManager({ managerId: VERA, reason }, LEADER, T1),
    );
    stand.seedOther({ uuid: testUuid('b'), name: 'Б', at: T0 + 1 });
    const names = expectOk(await list()).map(({ name }) => name);
    expect(names).toEqual(['А', 'Б', 'В']);
  });

  it('цели из «Текущих» — здесь же, с признаком, и закрытые', async () => {
    stand.seed();
    const uuid = testUuid('current');
    stand.seedOther({ uuid, name: 'Сайт', current: true, at: T0 + 1 });
    const closed = testUuid('closed');
    stand.seedOther(
      { uuid: closed, name: 'Касса', current: true, at: T0 + 2 },
      (p) => p.stop('так', LEADER, T0 + 3),
    );
    const seen = expectOk(await list()).map((one) => [
      one.projectId,
      one.current,
      one.state,
    ]);
    expect<unknown[]>(seen).toEqual([
      [PROJECT, undefined, 'open'],
      [uuid, true, 'open'],
      [closed, true, 'stopped'],
    ]);
  });

  it('чего нет, того нет и в ответе', async () => {
    stand.seed();
    const [project] = JSON.parse(JSON.stringify(expectOk(await list())));
    expect(Object.keys(project).sort()).toEqual(
      [
        'projectId',
        'name',
        'manager',
        'managerLeft',
        'state',
        'dueMoves',
        'progress',
      ].sort(),
    );
  });

  it('руководитель проекта вышел из компании — это видно', async () => {
    stand.seed();
    stand.members(LEADER);
    const [project] = expectOk(await list());
    expect([project?.manager, project?.managerLeft]).toEqual([vera, true]);
  });

  it('цель и проект рядом: у проекта — руководитель его полиса и сам полис; «Полис» спрошен один раз', async () => {
    stand.seed();
    stand.seedOther({ ownPolisId: TEAM, at: T0 + 1 });
    stand.team(OLEG);

    const [goal, project] = expectOk(await list());

    expect(goal).toMatchObject({ manager: vera, managerLeft: false });
    expect(goal?.ownPolisId).toBeUndefined();
    expect(project).toMatchObject({
      ...{ ownPolisId: TEAM, managerLeft: false },
      manager: { personId: OLEG, name: 'Ведущая' },
    });
    expect(stand.polis.received).toHaveLength(1);
  });

  it('руководитель проекта в компании не состоит — «вышел» о нём не говорят', async () => {
    stand.seedOther({ ownPolisId: TEAM });
    stand.team(testUuid('stranger'));
    expect(expectOk(await list())[0]?.managerLeft).toBe(false);
  });

  it('принимающий назван — с именем, не назван — поля нет', async () => {
    stand.seed();
    const said = { acceptorId: GULNARA, reason };
    stand.given((p) => p.assignAcceptor(said, LEADER, T0));
    stand.seedOther({ at: T0 + 1 });

    const [named, other] = expectOk(await list());

    expect(named?.acceptor).toEqual({ personId: GULNARA, name: 'Гульнара' });
    expect(named).not.toHaveProperty('acceptorId');
    expect(other?.acceptor).toBeUndefined();
  });

  it('проектов нет или они чужие — список пуст', async () => {
    expect(expectOk(await list())).toEqual([]);
    stand.seedOther({ polisId: testUuid('other') });
    expect(expectOk(await list())).toEqual([]);
  });

  it('соседей спрашивает по разу: о компании и о тех, кого назовёт', async () => {
    stand.seed();
    stand.seedOther({}, (p) => p.stop(reason, LEADER, T1));
    const asked: string[] = [];
    stand.users.answer(GetUsersByIdsUcDef, ({ userIds }) => {
      asked.push(...userIds);
      return ok({ users: [], unavailable: [] });
    });

    expectOk(await list());

    expect(new Set(asked)).toEqual(new Set([VERA, OLEG, LEADER]));
    expect(stand.users.received).toHaveLength(1);
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS, nested: true },
    ]);
  });

  it('сервис людей молчит — список без имён, а не отказ', async () => {
    stand.seed();
    stand.silence();
    const [project] = expectOk(await list());
    expect(project?.manager).toStrictEqual({ personId: VERA });
    expect(project?.managerLeft).toBe(false);
  });

  it('компании нет, «Полис» или сервис людей сломался — отказ как есть', async () => {
    stand.seed();
    const failed = () => CoreErrors.SERVER_INTERNAL.err();
    stand.users.answer(GetUsersByIdsUcDef, failed);
    expectErr(await list(), 'SERVER_INTERNAL');
    stand.polis.answer(GetPolisUcDef, failed);
    expectErr(await list(), 'SERVER_INTERNAL');
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await list(), 'POLIS_NOT_FOUND');
  });
});
