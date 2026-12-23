import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { CompleteProjectUc } from './complete-project.uc';
import {
  as,
  LEADER,
  noField,
  POLIS,
  PROJECT,
  ProjectUcStand,
  REJECTED_FIELDS,
  T0,
  T1,
  VERA,
} from './project-uc.fixture';

let stand: ProjectUcStand;
let uc: CompleteProjectUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new CompleteProjectUc(stand.deps, stand.module);
});

const VALID = { projectId: PROJECT };

const complete = (by = LEADER, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('CompleteProjectUc', () => {
  it('руководитель закрыл: автор, день и событие', async () => {
    stand.seed('accepted');

    expect(expectOk(await complete())).toEqual({});

    const { state, closed } = stand.repo.restoredOrThrow(PROJECT).details();
    expect([state, closed]).toEqual(['completed', { by: LEADER, at: T1 }]);
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
    expect(stand.ctx.published).toMatchObject([
      { name: 'projects.project.completed', payload: { projectId: PROJECT } },
    ]);
  });

  it('свой день, автор или процент; ввод не того вида — отказ', async () => {
    stand.seed('accepted');
    const rejected = [...REJECTED_FIELDS, noField('reason')];
    for (const { extra, issue } of rejected) {
      const res = await complete(LEADER, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await complete(LEADER, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('ведущий сам не закроет — отказ права', async () => {
    stand.seed('accepted');
    const res = await complete(VERA);
    expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
      denyMessage: 'Это может только руководитель этой компании.',
    });
    stand.expectNothingWritten();
  });

  it('приняты не все — PROJECT_STAGES_NOT_ACCEPTED', async () => {
    stand.seed('submitted');
    const res = await complete();
    expect(expectErr(res, 'PROJECT_STAGES_NOT_ACCEPTED').payload).toEqual({
      accepted: 0,
      total: 1,
    });
    stand.expectNothingWritten();
  });

  it('проект закрыт — PROJECT_CLOSED', async () => {
    stand.seed('accepted');
    stand.given((p) => p.stop('так', LEADER, T0));
    const { payload } = expectErr(await complete(), 'PROJECT_CLOSED');
    expect(payload).toEqual({ state: 'stopped' });
    stand.expectNothingWritten();
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    stand.seed('accepted');
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await complete(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await complete(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
