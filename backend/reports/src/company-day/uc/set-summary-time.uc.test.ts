import { beforeEach, describe, expect, it } from 'bun:test';
import { GuestCaller } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { ALONE, as, behind } from '../../report/uc/report-uc.fixture';
import {
  COMPANY,
  CompanyDayUcStand,
  DEPARTMENT,
  EVENING,
  LEADER,
  MEMBER,
  PROJECT,
  T0,
} from './company-day-uc.fixture';

let stand: CompanyDayUcStand;
beforeEach(() => {
  stand = new CompanyDayUcStand();
});

describe('setSummaryTime', () => {
  const expectNothingWritten = () => expect(stand.repo.saved).toEqual([]);

  it('человек через приложение — назвал он; событий нет', async () => {
    expectOk(await stand.set({}, behind(LEADER)));
    const { named } = stand.repo.restoredOrThrow(COMPANY).snapshot();
    expect(named).toEqual({ ...EVENING, by: LEADER, at: T0 });
    expect(stand.ctx.published).toEqual([]);
  });

  it('назвали снова — нынешний час и нынешний назвавший', async () => {
    expectOk(await stand.set());
    expectOk(await stand.set({ hour: 7 }));
    expect(expectOk(await stand.get()).hour).toBe(7);
  });

  it.each([
    ['член, не организатор', as(MEMBER)],
    ['посторонний', as(testUuid('alien'))],
    ['приложение без человека', ALONE],
  ] as const)('О38: %s — ACCESS_DENIED', async (_, caller) => {
    expectErr(await stand.set({}, caller), 'ACCESS_DENIED');
    expectNothingWritten();
  });

  it('гость — UNAUTHORIZED', async () => {
    expectErr(await stand.set({}, new GuestCaller()), 'UNAUTHORIZED');
  });

  it.each([
    ['подразделение', DEPARTMENT],
    ['проект', PROJECT],
  ])('О38: %s — COMPANY_DAY_NOT_COMPANY', async (_, polisId) => {
    expectErr(await stand.set({ polisId }), 'COMPANY_DAY_NOT_COMPANY');
    expectNothingWritten();
  });

  it('О38: чужое приложение и без подписи — POLIS_OWNER_APP_OTHER; хозяин и команда — можно', async () => {
    stand.ownerApp = 'open-school';
    for (const app of ['u7-dev', undefined]) {
      const res = await stand.set({}, as(LEADER), app);
      const { payload } = expectErr(res, 'POLIS_OWNER_APP_OTHER');
      expect(payload).toEqual({ ownerApp: 'open-school' });
    }
    expectNothingWritten();
    expectOk(await stand.set({}, as(LEADER), 'open-school'));
    expectOk(await stand.set({ hour: 7 }, as(LEADER), 'cli'));
  });

  it('О38: такой уже стоит — COMPANY_DAY_TIME_SAME', async () => {
    expectOk(await stand.set());
    expectErr(await stand.set(), 'COMPANY_DAY_TIME_SAME');
    expect(stand.repo.saved).toHaveLength(1);
  });

  it('не называли, а назвали 5:00 по Asia/Oral — принято: теперь он назван', async () => {
    expectOk(await stand.set({ hour: 5 }));
    expect(expectOk(await stand.get()).named?.by.personId).toBe(LEADER);
  });

  it('полиса нет, компания закрыта', async () => {
    const polisId = testUuid('no');
    expectErr(await stand.set({ polisId }), 'POLIS_NOT_FOUND');
    stand.closed = true;
    expectErr(await stand.set(), 'POLIS_CLOSED');
    expectNothingWritten();
  });

  it.each([
    ['час 24', { hour: 24 }],
    ['час −1', { hour: -1 }],
    ['час с половиной', { hour: 5.5 }],
    ['пояса такого нет', { timeZone: 'Asia/Nowhere' }],
  ])('%s — INPUT_VALIDATION', async (_, input) => {
    expectErr(await stand.set(input), 'INPUT_VALIDATION');
  });
});
