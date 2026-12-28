import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { ChangeProjectUc } from './change-project.uc';
import {
  ALIEN,
  as,
  LEADER,
  noText,
  OLEG,
  oneLine,
  POLIS,
  PROJECT,
  ProjectUcStand,
  T0,
  T1,
  VERA,
} from './project-uc.fixture';

let stand: ProjectUcStand;
let uc: ChangeProjectUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new ChangeProjectUc(stand.deps, stand.module);
});

const VALID = {
  projectId: PROJECT,
  name: 'Полис',
  result: 'Две компании\nживут полисом',
  customer: 'Частная клиника',
  due: '2027-06-01',
  reason: 'Договорились заново',
};

const change = (by = LEADER, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('ChangeProjectUc', () => {
  it('руководитель компании изменил: новое, причина, автор и день', async () => {
    stand.seed();

    expect(expectOk(await change())).toEqual({});

    const project = stand.repo.restoredOrThrow(PROJECT);
    const { projectId, reason, ...said } = VALID;
    expect(project.details()).toMatchObject({ projectId, ...said });
    expect(stand.recorded().at(-1)).toMatchObject({
      kind: 'changed',
      at: T1,
      by: LEADER,
      reason,
    });
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
    expect(stand.ctx.published.map(({ name }) => name)).toEqual([
      'projects.project.changed',
    ]);
  });

  it('null снимает заказчика и срок; неназванное — прежнее', async () => {
    stand.seed('next', { customer: 'Мастерские' });
    stand.given((p) =>
      p.changeDetails({ due: '2027-05-01', reason: 'так' }, LEADER, T0),
    );
    const said = { projectId: PROJECT, customer: null, due: null };

    expectOk(
      await uc.handle({ ...said, reason: 'так' }, as(LEADER), TEST_TRACE),
    );

    const { name, customer, due, firstDue } = stand.repo
      .restoredOrThrow(PROJECT)
      .details();
    expect([name, customer, due, firstDue]).toEqual([
      'open-polis',
      undefined,
      undefined,
      '2027-05-01',
    ]);
  });

  it('причину не назвали — записано без неё', async () => {
    stand.seed();
    const said = { projectId: PROJECT, name: 'Полис', due: '2027-06-01' };

    expectOk(await uc.handle(said, as(VERA), TEST_TRACE));

    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.name).toBe('Полис');
    expect(stand.recorded().at(-1)).toMatchObject({
      kind: 'changed',
      by: VERA,
      reason: undefined,
    });
  });

  it('срок переносят вместе с именем, причины нет — PROJECT_REASON_REQUIRED', async () => {
    stand.seed();
    stand.given((p) => p.changeDetails({ due: '2027-05-01' }, LEADER, T0));
    expectErr(
      await change(LEADER, { reason: undefined }),
      'PROJECT_REASON_REQUIRED',
    );
    stand.expectNothingWritten();
  });

  it('ввод не того вида — отказ', async () => {
    stand.seed();
    const rejected = [
      { extra: { reason: ' ' }, issue: noText('reason') },
      { extra: { reason: null }, issue: noText('reason') },
      { extra: { name: 'раз\nдва' }, issue: oneLine('name') },
      { extra: { name: null }, issue: noText('name') },
      { extra: { result: ' ' }, issue: noText('result') },
      { extra: { customer: ' ' }, issue: noText('customer') },
      {
        extra: { due: '2027-02-30' },
        issue: { path: 'due', message: 'Такого дня нет в календаре' },
      },
    ];
    for (const { extra, issue } of rejected) {
      const res = await change(LEADER, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await change(LEADER, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('руководитель проекта правит свой: автор записи — он', async () => {
    stand.seed();
    expectOk(await change(VERA));
    expect(stand.recorded()).toMatchObject([{ kind: 'changed', by: VERA }]);
  });

  it('проект сменил руководителя: прежний больше не правит, новый — да', async () => {
    stand.seed();
    const handed = { managerId: OLEG, reason: 'так' };
    stand.given((p) => p.assignManager(handed, LEADER, T0));
    expectErr(await change(VERA), 'ACCESS_DENIED');
    stand.expectNothingWritten();
    expectOk(await change(OLEG));
  });

  it('член, который проект не ведёт, и руководитель проекта, вышедший из компании, — отказ говорит, кто может', async () => {
    stand.seed();
    const denyMessage =
      'Это может только организатор полиса, который управляет делом, или руководитель проекта, а у вложенной цели — и любой цели над ней. У проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта.';
    const { payload } = expectErr(await change(OLEG), 'ACCESS_DENIED');
    expect(payload).toMatchObject({ denyMessage });
    stand.members(LEADER, OLEG);
    expectErr(await change(VERA), 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('имя у другого проекта компании, прежнее и закрытого, — PROJECT_NAME_TAKEN', async () => {
    stand.seed();
    stand.seedOther({ name: 'Полис' }, (p) =>
      p.changeDetails({ name: 'Витрина', reason: 'так' }, LEADER, T0),
    );
    stand.seedOther({ uuid: testUuid('closed'), name: 'Касса' }, (p) =>
      p.stop('так', LEADER, T0),
    );
    for (const name of ['полис', 'Витрина', 'касса']) {
      const res = await change(LEADER, { name });
      expect(expectErr(res, 'PROJECT_NAME_TAKEN').payload).toEqual({ name });
    }
    stand.expectNothingWritten();
  });

  it('постороннему — отказ права, а не «имя занято»', async () => {
    stand.seed();
    stand.seedOther({ name: 'Полис' });
    expectErr(await change(ALIEN), 'ACCESS_DENIED');
  });

  it('то же имя в другой компании — можно; своё прежнее — тоже', async () => {
    stand.seed();
    stand.seedOther({ name: 'Полис', polisId: testUuid('other') });
    expectOk(await change());
    expectOk(await change(LEADER, { name: 'open-polis' }));
  });

  it('всё прежнее — PROJECT_NOTHING_CHANGED', async () => {
    stand.seed();
    const said = { projectId: PROJECT, name: 'open-polis', reason: 'так' };
    const res = await uc.handle(said, as(LEADER), TEST_TRACE);
    expectErr(res, 'PROJECT_NOTHING_CHANGED');
    stand.expectNothingWritten();
  });

  it('проект закрыт — PROJECT_CLOSED', async () => {
    stand.seed();
    stand.given((p) => p.stop('так', LEADER, T0));
    const { payload } = expectErr(await change(), 'PROJECT_CLOSED');
    expect(payload).toEqual({ state: 'stopped' });
    stand.expectNothingWritten();
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    stand.seed();
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await change(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await change(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
