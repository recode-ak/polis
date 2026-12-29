import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  create,
  expectUntouched,
  LEADER,
  lastRecord,
  T1,
  T2,
  T4,
} from './project.ar.fixture';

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

describe('ProjectAr: чьё решение', () => {
  it('названный закрыл выполненным — в деле и в записи он', () => {
    const project = named(create());
    expectOk(project.complete(GULNARA, T4, 'Да'));
    expect(project.details().closed).toMatchObject({ by: GULNARA, at: T4 });
    expect(lastRecord(project)).toMatchObject({
      ...{ kind: 'completed', by: GULNARA },
    });
  });
});
