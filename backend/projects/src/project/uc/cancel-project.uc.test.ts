import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { CancelProjectUc } from './cancel-project.uc';
import {
  as,
  LEADER,
  noText,
  POLIS,
  PROJECT,
  ProjectUcStand,
  T0,
  T1,
  VERA,
} from './project-uc.fixture';

let stand: ProjectUcStand;
let uc: CancelProjectUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new CancelProjectUc(stand.deps, stand.module);
});

const VALID = { projectId: PROJECT, reason: 'Заказчик\nпередумал' };

const cancel = (by = LEADER, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('CancelProjectUc', () => {
  it('руководитель компании отменил: причина, признак, автор, день и событие', async () => {
    stand.seed('submitted');

    expect(expectOk(await cancel())).toEqual({});

    const { state, closed } = stand.repo.restoredOrThrow(PROJECT).details();
    expect(state).toBe('stopped');
    expect(closed).toEqual({
      ...{ by: LEADER, at: T1, cancelled: true },
      reason: { text: VALID.reason, at: T1 },
    });
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
    expect(stand.ctx.published).toMatchObject([
      { name: 'projects.project.stopped', aggregateId: PROJECT },
    ]);
    expect(stand.recorded().at(-1)).toMatchObject({ cancelled: true });
  });

  it('ввод не того вида — отказ', async () => {
    stand.seed();
    const rejected = [
      { extra: { reason: ' ' }, issue: noText('reason') },
      { extra: { reason: undefined }, issue: noText('reason') },
    ];
    for (const { extra, issue } of rejected) {
      const res = await cancel(LEADER, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await cancel(LEADER, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('руководитель проекта сам не отменит — отказ права', async () => {
    stand.seed();
    const res = await cancel(VERA);
    expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
      denyMessage:
        'Завести дело может организатор полиса, где оно будет стоять, остальное — организатор полиса, который управляет делом. У заведённого проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта; организатор полиса уровнем выше входит в него сам, enterPolis.',
    });
    stand.expectNothingWritten();
  });

  it('повтор отличим от чужой остановки: «уже отменён» и «остановлен»', async () => {
    stand.seed();
    expectOk(await cancel());
    const again = expectErr(await cancel(), 'PROJECT_CLOSED');
    expect(again.payload).toStrictEqual({ state: 'stopped', cancelled: true });
    expect(stand.recorded()).toHaveLength(1);

    stand.seed();
    stand.given((p) => p.stop('так', LEADER, T0));
    const { payload } = expectErr(await cancel(), 'PROJECT_CLOSED');
    expect(payload).toStrictEqual({ state: 'stopped' });
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    stand.seed();
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await cancel(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await cancel(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
