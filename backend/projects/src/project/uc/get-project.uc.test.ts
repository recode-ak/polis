import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef } from '@polis/domain/polis/contract';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { CoreErrors, GuestCaller, ok } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { GetProjectUc } from './get-project.uc';
import {
  LEADER,
  noField,
  OLEG,
  POLIS,
  PROJECT,
  ProjectUcStand,
  REPO,
  repo,
  T0,
  T1,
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
      repos: [],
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
    const where = { record: 4, field: 'where', text: 'docs/a.md' } as const;
    expectOk(project.correctWords(where, VERA, T1));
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

  it('начал не ведущий, вернул один, принял другой — всё на виду и после приёмки', async () => {
    stand.seed();
    const done = { stage: 1, ready: 'Текст', where: 'docs/a.md' };
    const [stage, reason] = [1, 'так'];
    const fixed = { record: 7, field: 'words', text: 'Нет сроков' } as const;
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

  it('правленый и остановленный: первый срок, репозитории, кто закрыл и почему', async () => {
    stand.seed();
    for (const due of ['2027-05-01', '2027-06-01']) {
      const said = { due, result: `К ${due}`, reason: 'так' };
      stand.given((p) => p.changeDetails(said, LEADER, T0));
    }
    stand.given(
      (p) => p.connectRepo(repo(), OLEG, T0),
      (p) => p.stop('Нет денег', LEADER, T1),
    );

    expect(expectOk(await get())).toMatchObject({
      result: 'К 2027-06-01',
      resultChangedAt: T0,
      due: '2027-06-01',
      firstDue: '2027-05-01',
      dueMoves: 1,
      repos: [{ repo: REPO, by: oleg, at: T0 }],
      state: 'stopped',
      closed: { by: leader, at: T1, reason: { text: 'Нет денег', at: T1 } },
    });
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
    stand.users.answer(GetUsersByIdsUcDef, ({ userIds }) => {
      asked.push(...userIds);
      return ok({ users: [], unavailable: [] });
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
