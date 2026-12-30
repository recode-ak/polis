import { beforeEach, describe, expect, it } from 'bun:test';
import { GuestCaller } from 'dmg-core';
import { expectErr, expectOk } from 'dmg-core/testing';
import {
  as,
  BY_MENTOR,
  BY_STUDENT,
  behind,
  MENTOR,
  openInput,
  POLIS,
  QuestionnairesStand,
  ROUND,
  SCHOOL,
  STUDENT,
  studentSays,
  T1,
  T2,
} from '../../questionnaires.fixture';

let stand: QuestionnairesStand;
beforeEach(async () => {
  stand = new QuestionnairesStand();
  expectOk(await stand.open({ ...openInput, expiresAt: T2 }));
  stand.ctx.setNow(T1);
});

const notice = {
  name: 'questionnaires.round.closed',
  payload: { app: SCHOOL, roundId: ROUND, polisId: POLIS },
};
const seen = async () => expectOk(await stand.round(new GuestCaller()));

describe('CloseRoundUc', () => {
  it('круг закрыт с причиной, весть одна, задачи не закончивших сняты', async () => {
    expectOk(await stand.save(studentSays, as(STUDENT)));
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    expect(expectOk(await stand.close('Вернулся'))).toEqual({ closed: true });
    const { closed, answers } = await seen();
    expect(closed).toEqual({ by: 'app', at: T1, reason: 'Вернулся' });
    expect(answers?.map(({ answered }) => answered)).toEqual([false, true]);
    expect(stand.outcomes).toEqual(['done', 'cancelled']);
    expect(await stand.taskStates()).toEqual(['closed', 'closed']);
    expect(await stand.notices()).toEqual([notice]);
    expect(await stand.settle()).toEqual({ processed: 0, failed: 0 });
  });

  it('повтор — closed: false, прежняя причина, ничего не записано', async () => {
    expectOk(await stand.close('Вернулся', SCHOOL, behind(MENTOR)));
    const before = await stand.roundRepo.findById(ROUND);
    const { length } = stand.projects.received;
    stand.ctx.setNow(T2);
    expect(expectOk(await stand.close('Иначе'))).toEqual({ closed: false });
    const after = await stand.roundRepo.findById(ROUND);
    expect(after?.snapshot()).toEqual(before?.snapshot() as never);
    expect(stand.projects.received).toHaveLength(length);
    expect(await stand.notices()).toEqual([notice]);
  });

  it('срок вышел раньше, прогона ещё не было — closed: false, by: expired', async () => {
    stand.ctx.setNow(T2);
    expect(expectOk(await stand.close())).toEqual({ closed: false });
    expect((await seen()).closed).toEqual({ by: 'expired', at: T2 });
    await stand.settle();
    expect(stand.outcomes).toEqual(['expired', 'expired']);
    expect(await stand.notices()).toEqual([notice]);
  });

  it('круга нет — ROUND_NOT_FOUND', async () => {
    stand = new QuestionnairesStand();
    const res = await stand.close();
    expect(expectErr(res, 'ROUND_NOT_FOUND').payload).toEqual({
      roundId: ROUND,
    });
  });

  it.each(['u7-dev', 'cli', null])(
    'не из приложения круга (%p) — ACCESS_DENIED, круг открыт',
    async (app) => {
      expectErr(await stand.close('Вернулся', app), 'ACCESS_DENIED');
      expect((await seen()).closed).toBeUndefined();
    },
  );

  it('человек и гость сами круга не закрывают', async () => {
    for (const caller of [as(MENTOR), new GuestCaller()]) {
      expect((await stand.close('Вернулся', SCHOOL, caller)).ok).toBe(false);
    }
    expect(stand.tasks.size).toBe(2);
  });

  it.each([
    ['пустая', ' '],
    ['длиннее 500', 'я'.repeat(501)],
  ])('причина %s — INPUT_VALIDATION', async (_name, reason) => {
    expectErr(await stand.close(reason), 'INPUT_VALIDATION');
  });

  it('запись не удалась — отказ, задачи целы, вести нет', async () => {
    const { roundRepo } = stand;
    const stale = await roundRepo.findById(ROUND);
    expectOk(await stand.finish(BY_STUDENT, as(STUDENT)));
    // Круг тем временем изменил другой процесс.
    roundRepo.findById = async () => stale;
    expectErr(await stand.close(), 'VERSION_CONFLICT');
    expect([...stand.tasks.keys()]).toEqual([BY_MENTOR]);
    expect(await stand.notices()).toEqual([]);
  });

  it.each(['прогон', 'повтор'])(
    'задача сорвалась — успех, причина в журнале; доводит %s',
    async (by) => {
      stand.breaks = { left: 2, when: 'before' };
      expect(expectOk(await stand.close())).toEqual({ closed: true });
      expect(await stand.taskStates()).toEqual(['closed', 'open']);
      expect(stand.lags()).toEqual([
        `Задачи круга ${ROUND} отстали: SERVER_INTERNAL`,
      ]);
      if (by === 'прогон') await stand.settle();
      else expectOk(await stand.close());
      expect(stand.outcomes).toEqual(['cancelled', 'cancelled']);
      expect(await stand.taskStates()).toEqual(['closed', 'closed']);
    },
  );
});
