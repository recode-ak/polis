import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { POLIS } from './report.fixture';
import { type ReportPlace, ReportRules } from './report.rules';

const { reportGoalNotProject, goalIsHere, dayNotLate } = ReportRules.rules;
/** Сейчас: 20 января, поздний вечер по UTC. */
const NOW = Date.UTC(2027, 0, 20, 23, 30);
const on = (day: number, hour = 0) => Date.UTC(2027, 0, day, hour);
const place: ReportPlace = { polisId: POLIS, day: '2027-01-20', now: NOW };
const goal = { polis: { polisId: POLIS } };

const check = (part: Partial<ReportPlace>) =>
  dayNotLate.check({ place: { ...place, ...part } });

describe('ReportRules.dayNotLate', () => {
  it.each(['2027-01-20', '2027-01-21', '2026-01-20'])(
    'сегодня, завтра и прошлый год — можно: %s',
    (day) => {
      expectOk(check({ day }));
    },
  );

  it('послезавтра — REPORT_DAY_LATE, latest — завтра по UTC', () => {
    const { payload } = expectErr(
      check({ day: '2027-01-22' }),
      'REPORT_DAY_LATE',
    );
    expect(payload).toEqual({ latest: '2027-01-21' });
  });

  const closed = (at: number, more = {}) => ({ closed: { at, ...more } });

  it.each<[string, Partial<ReportPlace>]>([
    ['цель', { goal: { ...goal, ...closed(on(10, 23)) } }],
    ['полис', { polisClosed: { at: on(10) } }],
    [
      'оба, раньше — цель',
      { goal: { ...goal, ...closed(on(10)) }, polisClosed: { at: on(12) } },
    ],
    [
      'оба, раньше — полис',
      { goal: { ...goal, ...closed(on(12)) }, polisClosed: { at: on(10) } },
    ],
  ])('закрыли 10-го — %s: 11-е можно, 12-е нет', (_, part) => {
    expectOk(check({ ...part, day: '2027-01-11' }));
    const { payload } = expectErr(
      check({ ...part, day: '2027-01-12' }),
      'REPORT_DAY_LATE',
    );
    expect(payload).toEqual({ latest: '2027-01-11' });
  });

  it('закрыли 10-го задним числом, 7-м: отчёт за 9-е — можно', () => {
    const past = closed(on(10), { happened: { at: on(7) } });
    expectOk(check({ goal: { ...goal, ...past }, day: '2027-01-09' }));
  });
});

describe('ReportRules: цель', () => {
  it('у проекта свой полис — PROJECT_HAS_OWN_POLIS с ним', () => {
    const ownPolisId = testUuid('team');
    const res = reportGoalNotProject.check({
      place: { ...place, goal: { ...goal, ownPolisId } },
    });
    expect(expectErr(res, 'PROJECT_HAS_OWN_POLIS').payload).toEqual({
      ownPolisId,
    });
    expectOk(reportGoalNotProject.check({ place: { ...place, goal } }));
  });

  it('стоит в другом полисе — REPORT_GOAL_ELSEWHERE с ним', () => {
    const polisId = testUuid('other');
    const far = { polis: { polisId } };
    const res = goalIsHere.check({ place: { ...place, goal: far } });
    const { payload } = expectErr(res, 'REPORT_GOAL_ELSEWHERE');
    expect(payload).toEqual({ polisId });
    expectOk(goalIsHere.check({ place: { ...place, goal } }));
  });

  it('цели нет или это повтор — правила молчат', () => {
    for (const rule of [reportGoalNotProject, goalIsHere, dayNotLate]) {
      expectOk(rule.check({ place }));
      expectOk(rule.check({ place: undefined }));
    }
  });
});
