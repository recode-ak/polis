import { beforeEach, describe, expect, it } from 'bun:test';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
} from '@polis/domain/polis/contract';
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
    stand.seed('accepted', { customer: 'Мастерские' }, 'customer');

    expect(expectOk(await get())).toEqual({
      projectId: PROJECT,
      polis: { polisId: POLIS, name: 'u7-dev' },
      name: 'open-polis',
      result: 'Любая компания живёт полисом',
      since: T0,
      customer: 'Мастерские',
      manager: vera,
      managerLeft: false,
      state: 'open',
      dueMoves: 0,
      progress: {
        accepted: 1,
        total: 1,
        submitted: 0,
        started: 0,
        addedAfterStart: 0,
        removed: 0,
        split: 0,
        dueMoves: 0,
      },
      lastMoveAt: T0,
      lastAcceptedAt: T0,
      stages: [
        {
          stage: 1,
          name: 'Замысел',
          result: 'Текст',
          check: 'Прочесть',
          state: 'accepted',
          started: { by: vera, at: T0 },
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
      dropped: [],
    });
  });

  it('убранная стадия — отдельно, с именем убравшего; исправленные слова — с прежними', async () => {
    const project = stand.seed('submitted');
    const extra = { name: 'Показ', result: 'Экран', check: 'Открыть' };
    expectOk(project.addStage(extra, VERA, T0));
    const removed = { stage: 2, reason: 'Не нужен' };
    expectOk(project.removeStage(removed, OLEG, T1));
    const where = {
      record: 4,
      field: 'where',
      was: 'docs/concept.md',
    } as const;
    const fixed = { ...where, text: 'docs/a.md' };
    expectOk(project.correctWords(fixed, VERA, T1));
    stand.repo.seed(project.snapshot());

    const { stages, dropped } = expectOk(await get());

    expect(dropped).toEqual([
      {
        stage: 2,
        ...extra,
        state: 'removed',
        by: oleg,
        at: T1,
        reason: { text: 'Не нужен', at: T1 },
      },
    ]);
    expect(stages[0]?.submission?.where).toEqual({
      text: 'docs/a.md',
      at: T1,
      previous: [{ text: 'docs/concept.md', at: T0 }],
    });
  });

  it('начал один, вернул другой — имена свои; у ушедшей из плана — тоже', async () => {
    stand.seed('started');
    const done = { stage: 1, ready: 'Текст', where: 'docs/a.md' };
    const back = { stage: 1, words: 'Нет цен' };
    stand.given(
      (p) => p.submitStage(done, VERA, T0),
      (p) => p.returnStage(back, OLEG, T1),
    );
    const path = {
      started: { by: vera, at: T0 },
      returned: {
        times: 1,
        by: oleg,
        at: T1,
        words: { text: 'Нет цен', at: T1 },
      },
    };

    const [stage] = expectOk(await get()).stages;
    expect(stage).toMatchObject({ state: 'started', ...path });

    const removed = { stage: 1, reason: 'Не нужна' };
    stand.given((p) => p.removeStage(removed, LEADER, T1));
    const [gone] = expectOk(await get()).dropped;
    expect(gone).toMatchObject({ state: 'removed', by: leader, ...path });
  });

  it('начал не руководитель проекта, вернул один, принял другой — всё на виду и после приёмки', async () => {
    stand.seed();
    const done = { stage: 1, ready: 'Текст', where: 'docs/a.md' };
    const [stage, reason] = [1, 'так'];
    const remark = { record: 7, field: 'words', was: 'Нет цен' } as const;
    const fixed = { ...remark, text: 'Нет сроков' };
    stand.given(
      (p) => p.startStage(stage, OLEG, T0 + 1),
      (p) => p.moveStageDue({ stage, due: '2027-02-15', reason }, VERA, T0 + 2),
      (p) => p.moveStageDue({ stage, due: '2027-03-01', reason }, VERA, T0 + 3),
      (p) => p.submitStage(done, VERA, T0 + 4),
      (p) => p.returnStage({ stage, words: 'Нет цен' }, LEADER, T0 + 5),
      (p) => p.correctWords(fixed, LEADER, T0 + 6),
      (p) => p.submitStage(done, OLEG, T0 + 7),
      (p) => p.acceptStage({ stage, words: 'да', basis: 'own' }, VERA, T0 + 8),
    );

    const { stages, progress, dueMoves } = expectOk(await get());

    expect(stages[0]).toMatchObject({
      state: 'accepted',
      firstDue: '2027-02-15',
      due: '2027-03-01',
      submission: { by: oleg, at: T0 + 7 },
      acceptance: { by: vera, at: T0 + 8 },
    });
    expect(stages[0]?.started).toEqual({ by: oleg, at: T0 + 1 });
    expect(stages[0]?.returned).toEqual({
      times: 1,
      by: leader,
      at: T0 + 5,
      words: {
        text: 'Нет сроков',
        at: T0 + 6,
        previous: [{ text: 'Нет цен', at: T0 + 5 }],
      },
    });
    // Перенос стадии: у самого проекта срока и не было.
    expect([progress.dueMoves, dueMoves]).toEqual([1, 0]);
  });

  it('чего нет, того нет и в ответе: срок, заказчик, ход, сдача', async () => {
    stand.seed();
    const project = JSON.parse(JSON.stringify(expectOk(await get())));
    const own = ['due', 'firstDue', 'customer', 'closed', 'resultChangedAt'];
    for (const field of [...own, 'lastMoveAt', 'lastAcceptedAt']) {
      expect(project).not.toHaveProperty(field);
    }
    const ofStage = ['due', 'firstDue', 'changedAt', 'splitFrom'];
    const ofPath = ['started', 'returned', 'submission', 'acceptance'];
    for (const field of [...ofStage, ...ofPath]) {
      expect(project.stages[0]).not.toHaveProperty(field);
    }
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

    stand.seed('accepted');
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
    stand.seed('accepted');
    name(GULNARA);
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

  it('принимающий назван — с именем; решил он — видно у возврата и приёмки, и чем вернули', async () => {
    stand.seed('submitted');
    expect(expectOk(await get()).acceptor).toBeUndefined();
    const said = { stage: 1, words: 'Да', basis: 'own' } as const;
    const sent = { stage: 1, ready: 'Текст', where: 'docs' };
    stand.given(
      (p) => p.assignAcceptor({ acceptorId: GULNARA, reason }, LEADER, T0),
      (p) => p.returnStage(said, GULNARA, T0),
      (p) => p.submitStage(sent, VERA, T0),
      (p) => p.acceptStage(said, GULNARA, T0),
    );
    stand.participants({ [POLIS]: [GULNARA] });
    const gulnara = { personId: GULNARA, name: 'Гульнара' };
    const { acceptor, stages, ...rest } = expectOk(await get());
    expect(acceptor).toEqual(gulnara);
    expect(rest).not.toHaveProperty('acceptorId');
    const decided = { by: gulnara, basis: 'own', byAcceptor: true };
    expect(stages[0]).toMatchObject({ returned: decided, acceptance: decided });
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const missing = expectErr(await get({ projectId }), 'PROJECT_NOT_FOUND');
    expect(missing.payload).toEqual({ projectId });
  });

  it('сервис людей молчит — проект без имён, а не отказ', async () => {
    stand.seed('accepted');
    stand.silence();
    const { polis, manager, stages } = expectOk(await get());
    expect(polis).toEqual({ polisId: POLIS, name: 'u7-dev' });
    expect(manager).toStrictEqual({ personId: VERA });
    expect(stages[0]?.acceptance?.by).toStrictEqual({ personId: LEADER });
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
    stand.seed('next', { ownPolisId: TEAM });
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
    stand.seed('next', { ownPolisId: TEAM });
    stand.team(testUuid('stranger'));

    expect(expectOk(await get())).toMatchObject({
      polis: { polisId: POLIS, name: 'u7-dev' },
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
