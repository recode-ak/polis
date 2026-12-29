import { beforeEach, describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  COMPANY,
  CompanyDayUcStand,
  DEPARTMENT,
  EVENING,
  LEADER,
  NESTED,
  NESTED_PROJECT,
  PROJECT,
  T0,
} from './company-day-uc.fixture';

const HOUR = 60 * 60_000;
let stand: CompanyDayUcStand;
beforeEach(() => {
  stand = new CompanyDayUcStand();
});

describe('getSummaryTime', () => {
  it('О36: не назван — 5:00 по Asia/Oral, named нет; ждёт ближайшего', async () => {
    expect(expectOk(await stand.get())).toStrictEqual({
      company: { polisId: COMPANY, name: 'Мастерская' },
      ...{ hour: 5, timeZone: 'Asia/Oral' },
      next: Date.parse('2027-01-12T05:00+05:00'),
    });
  });

  it('О37: было 5:00, назвали 19:00 — следующий сегодня, через 14 часов после границы', async () => {
    expect(expectOk(await stand.set())).toEqual({});
    const time = expectOk(await stand.get());
    expect(time).toStrictEqual({
      company: { polisId: COMPANY, name: 'Мастерская' },
      ...EVENING,
      named: { by: { personId: LEADER, name: 'Анна' }, at: T0 },
      next: Date.parse('2027-01-11T19:00+05:00'),
    });
    const before = Date.parse('2027-01-11T05:00+05:00');
    expect(time.next - before).toBe(14 * HOUR);
  });

  it('было 19:00, назвали 5:00 — граница прошла в 5 утра: next — она, а не завтра', async () => {
    expectOk(await stand.set());
    const day = stand.repo.restoredOrThrow(COMPANY);
    expectOk(day.startFrom(Date.parse('2027-01-10T19:00+05:00'), T0));
    await stand.repo.save(day);
    expectOk(await stand.set({ hour: 5 }));
    const { next } = expectOk(await stand.get());
    expect(next).toBe(Date.parse('2027-01-11T05:00+05:00'));
  });

  it('у всего внутри — час компании; у вложенной компании — свой', async () => {
    expectOk(await stand.set());
    for (const polisId of [DEPARTMENT, PROJECT]) {
      expect(expectOk(await stand.get(polisId))).toMatchObject({
        ...{ company: { polisId: COMPANY }, hour: 19 },
      });
    }
    for (const polisId of [NESTED, NESTED_PROJECT]) {
      const time = expectOk(await stand.get(polisId));
      const company = { polisId: NESTED, name: 'Школа' };
      expect(time).toMatchObject({ company, hour: 5 });
      expect(time).not.toHaveProperty('named');
    }
  });

  it('сервис людей молчит — час есть, назвавший без имени', async () => {
    expectOk(await stand.set());
    stand.silence();
    const { named } = expectOk(await stand.get());
    expect(named).toStrictEqual({ by: { personId: LEADER }, at: T0 });
  });

  it('полиса нет — POLIS_NOT_FOUND', async () => {
    const polisId = testUuid('no');
    const { payload } = expectErr(await stand.get(polisId), 'POLIS_NOT_FOUND');
    expect(payload).toEqual({ polisId });
  });
});
