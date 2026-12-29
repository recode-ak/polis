import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import { POLIS } from '../report/report.fixture';
import { type WeekPlace, WeekReportRules } from './week-report.rules';

const { weekNotLate } = WeekReportRules.rules;
const on = (day: number, hour = 0) => Date.UTC(2027, 0, day, hour);
/** Сейчас: воскресенье 17 января, поздний вечер по UTC. */
const place: WeekPlace = {
  ...{ polisId: POLIS, now: on(17, 23) },
  ...{ from: '2027-01-11', to: '2027-01-17' },
};
const check = (part: Partial<WeekPlace>) =>
  weekNotLate.check({ place: { ...place, ...part } });
const late = (part: Partial<WeekPlace>) =>
  expectErr(check(part), 'REPORT_DAY_LATE').payload;

describe('WeekReportRules.weekNotLate', () => {
  const goal = { polis: { polisId: POLIS } };
  /** Закрыли в среду, 13-го. */
  const closed = { at: on(13, 20) };

  it.each<[string, Partial<WeekPlace>]>([
    ['цель', { goal: { ...goal, closed } }],
    ['полис', { polisClosed: closed }],
  ])(
    'О122: закрыли в среду — %s: эта неделя годится, следующая — нет',
    (_, part) => {
      expectOk(check(part));
      expectOk(check({ ...part, from: '2027-01-14' }));
      const next = { from: '2027-01-15', to: '2027-01-18' };
      expect(late({ ...part, ...next })).toEqual({ latest: '2027-01-14' });
    },
  );

  it('О122: последний день — завтра можно, послезавтра нет; прошлое не ограничено', () => {
    expectOk(check({ to: '2027-01-18' }));
    expect(late({ to: '2027-01-19' })).toEqual({ latest: '2027-01-18' });
    expectOk(check({ from: '2025-01-06', to: '2025-01-12' }));
  });

  it('поздние оба дня — сперва о первом', () => {
    const part = { goal: { ...goal, closed } };
    const days = { from: '2027-01-18', to: '2027-01-24' };
    expect(late({ ...part, ...days })).toEqual({ latest: '2027-01-14' });
  });

  it('дело закрыли, а поздний — последний день: граница — завтра', () => {
    const part = { goal: { ...goal, closed }, to: '2027-01-19' };
    expect(late(part)).toEqual({ latest: '2027-01-18' });
  });

  it('повтор записанной — правило молчит', () => {
    expectOk(weekNotLate.check({ place: undefined }));
  });
});
