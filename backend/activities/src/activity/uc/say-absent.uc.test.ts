import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  ActivitiesStand,
  ALIEN,
  ALONE,
  as,
  behind,
  FINE,
  GROUP,
  GUEST,
  MARK,
  T1,
  T2,
  taken,
  VERA,
} from '../../activities.fixture';

let stand: ActivitiesStand;
/** Марк отметил Веру: «сделал». */
beforeEach(async () => {
  stand = new ActivitiesStand();
  expectOk(await stand.open());
  stand.ctx.setNow(T1);
  const done = { ...taken, state: 'done' as const, answer: FINE };
  expectOk(await stand.mark(done, behind(MARK)));
  stand.ctx.setNow(T2);
});
const vera = async () => expectOk(await stand.get()).people[0];

describe('SayAbsentUc', () => {
  it.each([
    ['сам', as(VERA)],
    ['через операцию приложения', behind(VERA)],
  ])(
    'человек %s — записано о нём, сейчас; повтор не пишет',
    async (_name, by) => {
      expect(expectOk(await stand.sayAbsent(by))).toEqual({ changed: true });
      const said = await vera();
      expect(said).toMatchObject({ state: 'absent', since: T2 });
      expect(said?.marks).toEqual([
        { state: 'done', at: T1, by: MARK, answer: FINE },
        { state: 'absent', at: T2, by: VERA },
      ]);
      const before = await stand.stored();
      stand.ctx.setNow(T2 + 1);
      expect(expectOk(await stand.sayAbsent(by))).toEqual({ changed: false });
      expect(await stand.stored()).toEqual(before);
    },
  );

  it('другое приложение, cli и без подписи — ACCESS_DENIED', async () => {
    const before = await stand.stored();
    for (const app of ['u7-dev', 'cli', null]) {
      expectErr(await stand.sayAbsent(as(VERA), app), 'ACCESS_DENIED');
      // Раньше, чем «тебя не отмечали»: чужому приложению и этого не знать.
      expectErr(await stand.sayAbsent(as(ALIEN), app), 'ACCESS_DENIED');
    }
    expect(await stand.stored()).toEqual(before);
  });

  it('приложение без человека — ACCESS_DENIED, гость — UNAUTHORIZED', async () => {
    const before = await stand.stored();
    const alone = expectErr(await stand.sayAbsent(ALONE), 'ACCESS_DENIED');
    expect(alone.payload).toMatchObject({ rule: 'isSelf' });
    expectErr(await stand.sayAbsent(GUEST), 'UNAUTHORIZED');
    expect(await stand.stored()).toEqual(before);
  });

  it('его не отмечали или его нет в списке — ACTIVITY_NOT_MARKED', async () => {
    const before = await stand.stored();
    for (const personId of [MARK, ALIEN]) {
      expectErr(await stand.sayAbsent(as(personId)), 'ACTIVITY_NOT_MARKED');
    }
    expect(await stand.stored()).toEqual(before);
  });

  it('мероприятия нет — ACTIVITY_NOT_FOUND с его id, раньше прав', async () => {
    const activityId = testUuid('no');
    const res = await stand.sayAbsent(as(VERA), 'u7-dev', { activityId });
    expect(expectErr(res, 'ACTIVITY_NOT_FOUND')).toMatchObject({
      payload: { activityId },
    });
  });

  it('кончилось, полис закрыт и у другого — можно; обратно — уже нет', async () => {
    stand.closedPolises.add(GROUP);
    stand.owners.set(GROUP, 'u7-dev');
    expectOk(await stand.close());
    const asked = stand.asked;
    expect(expectOk(await stand.sayAbsent())).toEqual({ changed: true });
    expect(stand.asked).toBe(asked);
    const back = { ...taken, state: 'done' as const };
    expectErr(await stand.mark(back, behind(VERA)), 'ACTIVITY_CLOSED');
    expect((await vera())?.state).toBe('absent');
  });

  it.each([
    ['чужой человек', { personId: MARK }],
    ['незнакомое поле', { reason: 'Болел' }],
    ['id — не id', { activityId: 'review' }],
  ])('%s — INPUT_VALIDATION', async (_name, said) => {
    const res = await stand.sayAbsent(as(VERA), undefined, said);
    expectErr(res, 'INPUT_VALIDATION');
    expect((await vera())?.state).toBe('done');
  });
});
