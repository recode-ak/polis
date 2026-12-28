import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import * as v from 'valibot';
import { CompanyDayAr, CompanyDayArDef } from './company-day.ar';

const [COMPANY, ANNA, BORIS] = ['company', 'anna', 'boris'].map((name) =>
  testUuid(name),
) as [string, string, string];
const T0 = Date.UTC(2027, 0, 11);
const morning = { hour: 5, timeZone: 'Asia/Oral' };
const create = () => expectOk(CompanyDayAr.create(COMPANY, morning, ANNA, T0));

describe('CompanyDayAr', () => {
  it('назван: запись под id компании, кто и когда', () => {
    const day = create();
    expect(day.uuid).toBe(COMPANY);
    expect(day.named).toEqual({ ...morning, by: ANNA, at: T0 });
    expect(v.parse(CompanyDayArDef.state, day.snapshot())).toEqual(
      day.snapshot(),
    );
  });

  it.each([
    ['час', { ...morning, hour: 19 }],
    ['пояс', { ...morning, timeZone: 'Asia/Almaty' }],
  ])('сменили %s — новый назвавший, прежнего не осталось', (_, time) => {
    const day = create();
    expectOk(day.setTime(time, BORIS, T0 + 1));
    expect(day.named).toEqual({ ...time, by: BORIS, at: T0 + 1 });
    expect(JSON.stringify(day.snapshot())).not.toContain(ANNA);
  });

  it('О38: такой уже стоит — COMPANY_DAY_TIME_SAME, назвавший прежний', () => {
    const day = create();
    expectErr(
      day.setTime({ ...morning }, BORIS, T0 + 1),
      'COMPANY_DAY_TIME_SAME',
    );
    expect(day.named.by).toBe(ANNA);
  });

  it.each([-1, 24, 5.5])('час %p схема не пустит', (hour) => {
    const row = create().snapshot();
    const wrong = { ...row, named: { ...row.named, hour } };
    expect(v.is(CompanyDayArDef.state, wrong)).toBe(false);
  });
});
