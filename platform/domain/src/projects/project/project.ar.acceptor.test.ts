import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  allAccepted,
  create,
  expectUntouched,
  LEADER,
  lastRecord,
  stageOf,
  submission,
  T1,
  T2,
  T3,
  T4,
  VERA,
  withFirst,
} from './project.ar.fixture';
import { ProjectErrors } from './project.errors';
import { StageState } from './project.state';

const GULNARA = testUuid('gulnara');
const DANA = testUuid('dana');
const reason = 'Её слово решает';

const assign = (project: ProjectAr, acceptorId: string | null) =>
  project.assignAcceptor({ acceptorId, reason }, LEADER, T1);

/** Дело, где принимает Гульнара. */
const named = (project: ProjectAr) => {
  expectOk(assign(project, GULNARA));
  return project;
};

describe('ProjectAr.assignAcceptor', () => {
  it('назвали, сменили, сняли: в деле — нынешний, в записи — новый, прежний и причина', () => {
    const project = create({ customer: 'Клиника' });
    expect(project.acceptorId).toBeUndefined();
    for (const [acceptorId, previous, no] of [
      [GULNARA, null, 2],
      [DANA, GULNARA, 3],
      [null, DANA, 4],
    ] as const) {
      expectOk(assign(project, acceptorId));

      expect(project.acceptorId).toBe(acceptorId ?? undefined);
      expect(project.summary().acceptorId).toBe(acceptorId ?? undefined);
      expect(project.peopleIds().includes(GULNARA)).toBe(
        acceptorId === GULNARA,
      );
      expect(lastRecord(project)).toEqual({
        ...{ kind: 'acceptorAssigned', no, at: T1, by: LEADER },
        ...{ acceptorId, reason, was: { acceptorId: previous } },
      });
    }
  });

  it('тот же или снять неназванного — PROJECT_NOTHING_CHANGED', () => {
    const none = create();
    expectErr(assign(none, null), 'PROJECT_NOTHING_CHANGED');
    expectUntouched(none, 1);
    const same = named(create());
    expectErr(assign(same, GULNARA), 'PROJECT_NOTHING_CHANGED');
    expectUntouched(same, 2);
  });

  it('закрытое дело — PROJECT_CLOSED, и с тем же человеком; принимающий виден', () => {
    const project = named(create());
    expectOk(project.stop('так', LEADER, T2));
    for (const acceptorId of [GULNARA, DANA, null]) {
      expectErr(assign(project, acceptorId), 'PROJECT_CLOSED');
    }
    expect(project.acceptorId).toBe(GULNARA);
    expectUntouched(project, 3);
  });

  it('причину исправляет запись; само дело от этого прежнее', () => {
    const project = named(create());
    const fix = { record: 2, field: 'reason', was: reason } as const;
    expectOk(project.correctWords({ ...fix, text: 'Решает она' }, LEADER, T2));
    expect(lastRecord(project)).toMatchObject({
      ...{ kind: 'wordsCorrected', record: 2, text: 'Решает она' },
      was: { text: reason },
    });
    expect(project.acceptorId).toBe(GULNARA);
  });
});

/** Приёмка и возврат: чем отличаются решение названного и слова заказчика. */
const said = { stage: 1, words: 'Удобно' };
const accept = (project: ProjectAr, more = {}, by = LEADER) =>
  project.acceptStage({ ...said, basis: 'customer', ...more }, by, T3);
const giveBack = (project: ProjectAr, more = {}, by = LEADER) =>
  project.returnStage({ ...said, basis: 'customer', ...more }, by, T3);
const customer = 'Клиника';

describe('ProjectAr: чьё решение', () => {
  it('со слов заказчика — чьи слова, и в деле, и в записи: у приёмки и у возврата', () => {
    const decided = { customer, saidBy: 'Гульнара' };
    const back = withFirst('submitted', { customer });
    expectOk(giveBack(back, { saidBy: 'Гульнара' }));
    expect(stageOf(back, 1)?.returned).toEqual({
      ...{ times: 1, by: LEADER, at: T3, words: { text: 'Удобно', at: T3 } },
      ...{ basis: 'customer', ...decided },
    });
    expect(lastRecord(back)).toEqual({
      ...{ kind: 'stageReturned', no: 6, at: T3, by: LEADER, ...said },
      ...decided,
    });

    const taken = withFirst('submitted', { customer });
    expectOk(accept(taken, { saidBy: 'Гульнара' }));
    expect(stageOf(taken, 1)?.acceptance).toEqual({
      ...{ by: LEADER, at: T3, words: { text: 'Удобно', at: T3 } },
      ...{ basis: 'customer', ...decided },
    });
    expect(lastRecord(taken)).toEqual({
      ...{ kind: 'stageAccepted', no: 6, at: T3, by: LEADER, ...said },
      ...decided,
    });
  });

  it('возврат без основания — как прежде: ни заказчика, ни основания', () => {
    const project = withFirst('submitted', { customer });
    expectOk(giveBack(project, { basis: undefined }));
    expect(stageOf(project, 1)?.returned).toEqual({
      ...{ times: 1, by: LEADER, at: T3, words: { text: 'Удобно', at: T3 } },
    });
    expect(lastRecord(project)).toEqual({
      ...{ kind: 'stageReturned', no: 6, at: T3, by: LEADER, ...said },
    });
  });

  it('вернули своими — заказчика нет, основание видно', () => {
    const project = withFirst('submitted', { customer });
    expectOk(giveBack(project, { basis: 'own' }));
    const { returned } = stageOf(project, 1) ?? {};
    expect(returned?.basis).toBe('own');
    expect(returned?.customer).toBeUndefined();
  });

  it('возврат со слов заказчика, которого нет, — PROJECT_CUSTOMER_ABSENT', () => {
    const project = withFirst('submitted');
    expectErr(giveBack(project), 'PROJECT_CUSTOMER_ABSENT');
    expectUntouched(project, 5);
    expect(stageOf(project, 1)?.state).toBe('submitted');
  });

  it('решил названный — пометка в деле и в записи; сменили — у принятого осталась', () => {
    const own = { basis: 'own' };
    const project = named(withFirst('submitted', { customer }));
    expectOk(giveBack(project, own, GULNARA));
    expect(stageOf(project, 1)?.returned).toMatchObject({
      ...{ by: GULNARA, byAcceptor: true },
    });
    expect(lastRecord(project)).toMatchObject({
      ...{ kind: 'stageReturned', by: GULNARA, byAcceptor: true },
    });

    expectOk(project.submitStage(submission(1), VERA, T3));
    expectOk(accept(project, own, GULNARA));
    expect(lastRecord(project)).toMatchObject({
      ...{ kind: 'stageAccepted', by: GULNARA, byAcceptor: true },
    });
    expectOk(assign(project, null));
    expect(stageOf(project, 1)?.acceptance).toMatchObject({
      ...{ by: GULNARA, byAcceptor: true },
    });
  });

  it('названный говорит сам: со слов заказчика — PROJECT_ACCEPTOR_DECIDES, есть заказчик или нет', () => {
    for (const extra of [{ customer }, {}]) {
      const project = named(withFirst('submitted', extra));
      for (const res of [accept(project), giveBack(project)]) {
        expectErr(res, 'PROJECT_ACCEPTOR_DECIDES');
      }
      expectUntouched(project, 6);
    }
  });

  it('стадия не сдана — сначала это, чьё бы решение ни было', () => {
    const project = named(withFirst('started'));
    for (const res of [accept(project), giveBack(project)]) {
      expectErr(res, 'PROJECT_STAGE_WRONG_STATE');
    }
  });

  it('названный закрыл выполненным — в деле и в записи он', () => {
    const project = named(allAccepted());
    expectOk(project.complete(GULNARA, T4));
    expect(project.details().closed).toEqual({ by: GULNARA, at: T4 });
    expect(lastRecord(project)).toMatchObject({
      ...{ kind: 'completed', by: GULNARA },
    });
  });
});

describe('PROJECT_STAGE_WRONG_STATE', () => {
  const steps = {
    next: 'начать',
    started: 'сдать',
    submitted: 'принять или вернуть',
    accepted: 'новая стадия',
  };
  it.each(StageState.options)('%s: названы положение и шаг', (state) => {
    const { description } = ProjectErrors.STAGE_WRONG_STATE;
    const about = description
      .split('.')
      .find((sentence) => sentence.includes(`(${state})`));
    expect(about).toContain(steps[state]);
  });
});
