import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import * as v from 'valibot';
import { CompanyDayAr, CompanyDayArDef } from './company-day.ar';
import { CompanyDayNoticeEvents } from './company-day-notice.events';

const [COMPANY, ANNA, BORIS] = ['company', 'anna', 'boris'].map((name) =>
  testUuid(name),
) as [string, string, string];
const HOUR = 3_600_000;
const T0 = Date.UTC(2027, 0, 11);
const morning = { hour: 5, timeZone: 'Asia/Oral' };
const evening = { ...morning, hour: 19 };
const at = (moment: string) => Date.parse(`${moment}+05:00`);
const blank = () => expectOk(CompanyDayAr.create(COMPANY, T0));
const create = (time = morning) => {
  const day = blank();
  expectOk(day.setTime(time, ANNA, T0));
  return day;
};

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
    ['час', evening],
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
    expect(day.named?.by).toBe(ANNA);
  });

  it.each([-1, 24, 5.5])('час %p схема не пустит', (hour) => {
    const row = create().snapshot();
    const wrong = { ...row, named: { ...morning, by: ANNA, at: T0, hour } };
    expect(v.is(CompanyDayArDef.state, wrong)).toBe(false);
  });

  it('запись первой версии, без upTo и начатого, читается', () => {
    const { uuid, createdAt, updatedAt, version, named } = create().snapshot();
    const row = { uuid, createdAt, updatedAt, version, named };
    expect(CompanyDayAr.restore(row).named?.by).toBe(ANNA);
  });
});

describe('промежуток', () => {
  const now = at('2027-01-11T10:00');

  it('час не назван, а собирать можно: 5:00', () => {
    const day = blank();
    expect(day.window(now)).toEqual({
      ...{ from: at('2027-01-11T05:00'), to: at('2027-01-12T05:00') },
      ...morning,
    });
    expect(day.upTo).toBeUndefined();
  });

  it('О37: было 5:00, назвали 19:00 — от собранного, 14 часов', () => {
    const day = create();
    expectOk(day.startFrom(at('2027-01-11T05:00'), T0));
    expectOk(day.setTime(evening, ANNA, now));
    const { from, to } = day.window(now);
    expect([from, to - from]).toEqual([at('2027-01-11T05:00'), 14 * HOUR]);
  });

  it('было 19:00, в 10 утра назвали 5:00 — граница уже прошла: её и ждали', () => {
    const day = create(evening);
    expectOk(day.startFrom(at('2027-01-10T19:00'), T0));
    expectOk(day.setTime(morning, ANNA, now));
    const { from, to } = day.window(now);
    expect([from, to]).toEqual([
      at('2027-01-10T19:00'),
      at('2027-01-11T05:00'),
    ]);
  });

  it('О55: начат — смена часа его не касается; новый час — со следующего', () => {
    const day = create();
    expectOk(day.startFrom(at('2027-01-10T05:00'), T0));
    const window = day.window(now);
    expectOk(day.begin(window, now));
    expectOk(day.setTime(evening, ANNA, now));
    expect(day.window(now)).toEqual(window);
    expectOk(day.finish(now));
    expect(day.window(now)).toEqual({
      ...{ from: at('2027-01-11T05:00'), to: at('2027-01-11T19:00') },
      ...evening,
    });
  });

  it('О48: простой в пять дней — три последних, старше пропущены', () => {
    const day = create();
    expectOk(day.startFrom(at('2027-01-06T05:00'), T0));
    const days = [];
    for (let w = day.window(now); w.to <= now; w = day.window(now)) {
      expectOk(day.begin(w, now));
      expectOk(day.finish(now));
      days.push(w.from);
    }
    expect(days).toEqual(
      ['08', '09', '10'].map((date) => at(`2027-01-${date}T05:00`)),
    );
  });

  it('начатый до простоя дособирают, каким бы старым он ни был', () => {
    const day = create();
    expectOk(day.startFrom(at('2027-01-04T05:00'), T0));
    const begun = day.window(at('2027-01-05T05:00'));
    expectOk(day.begin(begun, T0));
    expect(day.window(now)).toEqual(begun);
  });

  it('собрано и помимо записи — берётся позднее', () => {
    const day = blank();
    const last = at('2027-01-10T19:00');
    expect(day.window(now, last).from).toBe(last);
    expectOk(day.startFrom(at('2027-01-11T05:00'), T0));
    expect(day.window(now, last).from).toBe(at('2027-01-11T05:00'));
  });

  it('терпения — на три прогона раз в час, и у каждого промежутка своё', () => {
    const day = blank();
    expect(day.isOutOfPatience(now)).toBe(false);
    expectOk(day.begin(day.window(now), now));
    expect(day.isOutOfPatience(now + 2 * HOUR)).toBe(false);
    expect(day.isOutOfPatience(now + 3 * HOUR - 50)).toBe(true);
    expectOk(day.finish(now));
    expect(day.isOutOfPatience(now + 9 * HOUR)).toBe(false);
  });
});

describe('собран ли день', () => {
  it('О115: час сменили на поздний — день ждёт второго своего итога', () => {
    const day = blank();
    expect(day.hasCollected('2027-01-11')).toBe(false);
    const end = at('2027-01-12T05:00');
    expectOk(day.startFrom(end, end));
    expect(day.hasCollected('2027-01-11')).toBe(true);
    expect(day.hasCollected('2027-01-12')).toBe(false);
    const ten = { hour: 10, timeZone: 'Asia/Oral' };
    expectOk(day.setTime(ten, testUuid('anna'), end + HOUR));
    expect(day.hasCollected('2027-01-11')).toBe(false);
  });
});

describe('весть «итог готов»', () => {
  const now = at('2027-01-12T05:00');
  const { from, to } = blank().window(at('2027-01-11T10:00'));
  const summary = {
    ...{ summaryId: testUuid('summary'), day: '2027-01-11', from, to },
    made: 'model',
  };
  const finished = (...ready: Parameters<CompanyDayAr['finish']> | []) => {
    const day = blank();
    const [, app, about] = ready;
    expectOk(day.begin({ ...morning, from, to }, now));
    expectOk(day.finish(now, app, about));
    return [
      day.upTo,
      day.pullEvents().map(({ name, payload }) => ({ name, payload })),
    ];
  };

  it('О72: хозяину компании — какой итог, день и границы', () => {
    const { made: _, ...about } = summary;
    expect(finished(now, 'open-school', summary)).toEqual([
      to,
      [
        {
          name: CompanyDayNoticeEvents.summaryReady.name,
          payload: { app: 'open-school', polisId: COMPANY, ...about },
        },
      ],
    ]);
  });

  it('О149: день кончает неделю — она в вести', () => {
    const week = {
      ...{ weekId: testUuid('week'), from: '2027-01-05', to: '2027-01-11' },
      ...{ gatherAt: now, waitUntil: now + HOUR },
    };
    const [, events] = finished(now, 'open-school', { ...summary, week });
    expect(events).toMatchObject([{ payload: { week } }]);
  });

  it('О72, О73: пустой день, «Данных нет» и нет хозяина — вести нет, а собрано', () => {
    expect(finished(now, 'open-school', undefined)).toEqual([to, []]);
    const none = { ...summary, made: 'none' };
    expect(finished(now, 'open-school', none)).toEqual([to, []]);
    expect(finished(now, undefined, summary)).toEqual([to, []]);
  });
});
