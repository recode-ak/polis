import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { CompleteProjectUc } from './complete-project.uc';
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
let uc: CompleteProjectUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new CompleteProjectUc(stand.deps, stand.module);
});

const VALID = { projectId: PROJECT };

const complete = (by = LEADER, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('CompleteProjectUc', () => {
  it('руководитель компании закрыл: автор, день и событие', async () => {
    stand.seed('accepted');

    expect(expectOk(await complete())).toEqual({});

    const { state, closed } = stand.repo.restoredOrThrow(PROJECT).details();
    expect([state, closed]).toEqual(['completed', { by: LEADER, at: T1 }]);
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
    expect(stand.ctx.published).toMatchObject([
      { name: 'projects.project.completed', aggregateId: PROJECT },
    ]);
  });

  it('стадий нет — со словами, что приняли; без них — отказ, ничего не записано', async () => {
    stand.seedOther();
    const other = { projectId: testUuid('other-project') };
    const { payload } = expectErr(
      await complete(LEADER, other),
      'PROJECT_STAGES_NOT_ACCEPTED',
    );
    expect(payload).toEqual({ accepted: 0, total: 0 });
    stand.expectNothingWritten();

    const words = 'Сайт открыт\nи принимает заказы';
    expectOk(await complete(LEADER, { ...other, words }));
    const { state, closed } = stand.repo
      .restoredOrThrow(other.projectId)
      .details();
    expect(state).toBe('completed');
    expect(closed).toEqual({
      ...{ by: LEADER, at: T1, words: { text: words, at: T1 } },
    });
    expect(stand.recorded().at(-1)).toMatchObject({ by: LEADER, words });
  });

  it('слова не того вида — отказ; пустые не то же, что не названные', async () => {
    stand.seed('accepted');
    const res = await complete(LEADER, { words: ' ' });
    expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
      noText('words'),
    ]);
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await complete(LEADER, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('руководитель проекта сам не закроет — отказ права', async () => {
    stand.seed('accepted');
    const res = await complete(VERA);
    expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
      denyMessage:
        'Завести дело может организатор полиса, где оно будет стоять, остальное — организатор полиса, который управляет делом. У заведённого проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта; организатор полиса уровнем выше входит в него сам, enterPolis.',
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
