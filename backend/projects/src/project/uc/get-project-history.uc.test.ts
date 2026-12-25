import { beforeEach, describe, expect, it } from 'bun:test';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { CoreErrors, GuestCaller, ok } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { GetProjectHistoryUc } from './get-project-history.uc';
import {
  LEADER,
  OLEG,
  PROJECT,
  ProjectUcStand,
  T0,
  T1,
  VERA,
} from './project-uc.fixture';

let stand: ProjectUcStand;
let uc: GetProjectHistoryUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new GetProjectHistoryUc(stand.deps, stand.module);
});

const get = (input: object = {}) =>
  uc.handle({ projectId: PROJECT, ...input }, new GuestCaller(), TEST_TRACE);

const leader = { personId: LEADER, name: 'Нурболат' };
const vera = { personId: VERA, name: 'Вера' };

/** Проект, где в день T1 у стадии назван срок. */
function seedMoved() {
  const project = stand.seed();
  const due = '2027-03-01';
  expectOk(
    project.moveStageDue({ stage: 1, due, reason: 'Готовы' }, LEADER, T1),
  );
  stand.repo.seed(project.snapshot());
}

describe('GetProjectHistoryUc', () => {
  it('гость видит записи по порядку: люди — с именами, руководитель проекта — тоже', async () => {
    stand.seed();

    expect(expectOk(await get()).records).toEqual([
      {
        kind: 'created',
        no: 1,
        at: T0,
        by: leader,
        name: 'open-polis',
        result: 'Любая компания живёт полисом',
        manager: vera,
      },
      {
        kind: 'stageAdded',
        no: 2,
        at: T0,
        by: vera,
        stage: 1,
        name: 'Замысел',
        result: 'Текст',
        check: 'Прочесть',
      },
    ]);
  });

  it('смена руководителя проекта: новый и прежний — с именами; правка — было и стало', async () => {
    stand.seed();
    const said = { reason: 'так' };
    stand.given(
      (p) => p.assignManager({ managerId: OLEG, ...said }, LEADER, T1),
      (p) => p.changeDetails({ customer: 'Клиника', ...said }, LEADER, T1),
    );

    const { records } = expectOk(await get({ since: T1 }));

    const reason = { text: 'так', at: T1 };
    expect(records).toEqual([
      {
        kind: 'managerAssigned',
        no: 3,
        at: T1,
        by: leader,
        manager: { personId: OLEG, name: 'Олег' },
        reason,
        was: { manager: vera },
      },
      {
        kind: 'changed',
        no: 4,
        at: T1,
        by: leader,
        customer: 'Клиника',
        reason,
        was: { customer: null },
      },
    ]);
  });

  it('правки без причины: поля нет, прежнее на месте', async () => {
    stand.seed();
    stand.given(
      (p) => p.changeDetails({ name: 'polis' }, LEADER, T1),
      (p) => p.changeStage({ stage: 1, name: 'Суть' }, VERA, T1),
      (p) => p.moveStageDue({ stage: 1, due: '2027-03-01' }, VERA, T1),
    );

    const { records } = expectOk(await get({ since: T1 }));

    const stage = { at: T1, by: vera, stage: 1 };
    expect(JSON.parse(JSON.stringify(records))).toEqual([
      {
        kind: 'changed',
        no: 3,
        at: T1,
        by: leader,
        name: 'polis',
        was: { name: 'open-polis' },
      },
      {
        kind: 'stageChanged',
        no: 4,
        ...stage,
        name: 'Суть',
        was: { name: 'Замысел' },
      },
      {
        kind: 'stageDueMoved',
        no: 5,
        ...stage,
        due: '2027-03-01',
        was: {},
      },
    ]);
  });

  it('с названного мига — только записи с него; чего не было, того нет', async () => {
    seedMoved();

    const { records } = expectOk(await get({ since: T1 }));

    expect(JSON.parse(JSON.stringify(records))).toEqual([
      {
        kind: 'stageDueMoved',
        no: 3,
        at: T1,
        by: leader,
        stage: 1,
        due: '2027-03-01',
        reason: { text: 'Готовы', at: T1 },
        was: {},
      },
    ]);
  });

  it('людей спрашивает один раз; кого сервис не знает — без имени', async () => {
    stand.seed();
    stand.users.answer(GetUsersByIdsUcDef, () =>
      ok({ users: [], unavailable: [] }),
    );
    const [created] = expectOk(await get()).records;
    expect(created).toMatchObject({
      by: { personId: LEADER },
      manager: { personId: VERA },
    });
    expect(stand.users.received).toHaveLength(1);
    expect(stand.polis.received).toEqual([]);
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const missing = expectErr(await get({ projectId }), 'PROJECT_NOT_FOUND');
    expect(missing.payload).toEqual({ projectId });
  });

  it('сервис людей молчит — записи без имён, а не отказ', async () => {
    stand.seed();
    stand.silence();
    const [created] = expectOk(await get()).records;
    expect(created).toMatchObject({ kind: 'created', name: 'open-polis' });
    expect(created?.by).toStrictEqual({ personId: LEADER });
  });

  it('сервис людей сломался — его отказ как есть', async () => {
    stand.seed();
    stand.users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVER_INTERNAL.err(),
    );
    expectErr(await get(), 'SERVER_INTERNAL');
  });
});
