import { beforeEach, describe, expect, it } from 'bun:test';
import { type Caller, GuestCaller, type Identified } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { ALONE, as, behind, fromApp } from '../../report/uc/report-uc.fixture';
import {
  COMPANY,
  CompanyDayUcStand,
  DEPARTMENT,
  LEADER,
  MEMBER,
  NESTED,
  NESTED_PROJECT,
  PROJECT,
  T0,
} from './company-day-uc.fixture';
import { GetSummaryTimeUc } from './get-summary-time.uc';
import { SetSummaryTimeUc } from './set-summary-time.uc';

const HOUR = 60 * 60_000;
const evening = { hour: 19, timeZone: 'Asia/Oral' };

let stand: CompanyDayUcStand;
beforeEach(() => {
  stand = new CompanyDayUcStand();
});
const set = (
  input: object = {},
  caller: Caller<Identified> = as(LEADER),
  app?: string,
) =>
  new SetSummaryTimeUc(stand.deps, stand.module).handle(
    { polisId: COMPANY, ...evening, ...input } as never,
    caller,
    fromApp(app),
  );
const get = async (
  polisId = COMPANY,
  caller: Caller<Identified> = new GuestCaller(),
) =>
  new GetSummaryTimeUc(stand.deps, stand.module).handle(
    { polisId } as never,
    caller,
    fromApp(),
  );

describe('getSummaryTime', () => {
  it('О36: не назван — 5:00 по Asia/Oral, named нет; ждёт ближайшего', async () => {
    expect(expectOk(await get())).toStrictEqual({
      company: { polisId: COMPANY, name: 'Мастерская' },
      ...{ hour: 5, timeZone: 'Asia/Oral' },
      next: Date.parse('2027-01-12T05:00+05:00'),
    });
  });

  it('О37: было 5:00, назвали 19:00 — следующий сегодня, через 14 часов после границы', async () => {
    expect(expectOk(await set())).toEqual({});
    const time = expectOk(await get());
    expect(time).toStrictEqual({
      company: { polisId: COMPANY, name: 'Мастерская' },
      ...evening,
      named: { by: { personId: LEADER, name: 'Анна' }, at: T0 },
      next: Date.parse('2027-01-11T19:00+05:00'),
    });
    const before = Date.parse('2027-01-11T05:00+05:00');
    expect(time.next - before).toBe(14 * HOUR);
  });

  it('у всего внутри — час компании; у вложенной компании — свой', async () => {
    expectOk(await set());
    for (const polisId of [DEPARTMENT, PROJECT]) {
      expect(expectOk(await get(polisId))).toMatchObject({
        ...{ company: { polisId: COMPANY }, hour: 19 },
      });
    }
    for (const polisId of [NESTED, NESTED_PROJECT]) {
      const time = expectOk(await get(polisId));
      const company = { polisId: NESTED, name: 'Школа' };
      expect(time).toMatchObject({ company, hour: 5 });
      expect(time).not.toHaveProperty('named');
    }
  });

  it('сервис людей молчит — час есть, назвавший без имени', async () => {
    expectOk(await set());
    stand.silence();
    const { named } = expectOk(await get());
    expect(named).toStrictEqual({ by: { personId: LEADER }, at: T0 });
  });

  it('полиса нет — POLIS_NOT_FOUND', async () => {
    const polisId = testUuid('no');
    const { payload } = expectErr(await get(polisId), 'POLIS_NOT_FOUND');
    expect(payload).toEqual({ polisId });
  });
});

describe('setSummaryTime', () => {
  const expectNothingWritten = () => expect(stand.repo.saved).toEqual([]);

  it('человек через приложение — назвал он; событий нет', async () => {
    expectOk(await set({}, behind(LEADER)));
    const { named } = stand.repo.restoredOrThrow(COMPANY).snapshot();
    expect(named).toEqual({ ...evening, by: LEADER, at: T0 });
    expect(stand.ctx.published).toEqual([]);
  });

  it('назвали снова — нынешний час и нынешний назвавший', async () => {
    expectOk(await set());
    expectOk(await set({ hour: 7 }));
    expect(expectOk(await get()).hour).toBe(7);
  });

  it.each([
    ['член, не организатор', as(MEMBER)],
    ['посторонний', as(testUuid('alien'))],
    ['приложение без человека', ALONE],
  ] as const)('О38: %s — ACCESS_DENIED', async (_, caller) => {
    expectErr(await set({}, caller), 'ACCESS_DENIED');
    expectNothingWritten();
  });

  it('гость — UNAUTHORIZED', async () => {
    expectErr(await set({}, new GuestCaller()), 'UNAUTHORIZED');
  });

  it.each([
    ['подразделение', DEPARTMENT],
    ['проект', PROJECT],
  ])('О38: %s — SUMMARY_NOT_COMPANY', async (_, polisId) => {
    expectErr(await set({ polisId }), 'SUMMARY_NOT_COMPANY');
    expectNothingWritten();
  });

  it('О38: чужое приложение и без подписи — POLIS_OWNER_APP_OTHER; хозяин и команда — можно', async () => {
    stand.ownerApp = 'open-school';
    for (const app of ['u7-dev', undefined]) {
      const res = await set({}, as(LEADER), app);
      const { payload } = expectErr(res, 'POLIS_OWNER_APP_OTHER');
      expect(payload).toEqual({ ownerApp: 'open-school' });
    }
    expectNothingWritten();
    expectOk(await set({}, as(LEADER), 'open-school'));
    expectOk(await set({ hour: 7 }, as(LEADER), 'cli'));
  });

  it('О38: такой уже стоит — SUMMARY_TIME_SAME', async () => {
    expectOk(await set());
    expectErr(await set(), 'SUMMARY_TIME_SAME');
    expect(stand.repo.saved).toHaveLength(1);
  });

  it('не называли, а назвали 5:00 по Asia/Oral — принято: теперь он назван', async () => {
    expectOk(await set({ hour: 5 }));
    expect(expectOk(await get()).named?.by.personId).toBe(LEADER);
  });

  it('полиса нет, компания закрыта', async () => {
    const polisId = testUuid('no');
    expectErr(await set({ polisId }), 'POLIS_NOT_FOUND');
    stand.closed = true;
    expectErr(await set(), 'POLIS_CLOSED');
    expectNothingWritten();
  });

  it.each([
    ['час 24', { hour: 24 }],
    ['час −1', { hour: -1 }],
    ['час с половиной', { hour: 5.5 }],
    ['пояса такого нет', { timeZone: 'Asia/Nowhere' }],
  ])('%s — INPUT_VALIDATION', async (_, input) => {
    expectErr(await set(input), 'INPUT_VALIDATION');
  });
});
