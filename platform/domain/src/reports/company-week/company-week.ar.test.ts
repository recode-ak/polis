import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import * as v from 'valibot';
import { CompanyWeekAr, CompanyWeekArDef } from './company-week.ar';

const [COMPANY, ANNA, BORIS] = ['company', 'anna', 'boris'].map((name) =>
  testUuid(name),
) as [string, string, string];
const HOUR = 3_600_000;
const day = { hour: 5, timeZone: 'Asia/Oral' };
const at = (moment: string) => Date.parse(`${moment}+05:00`);
// 11 января 2027 — понедельник; завели в среду, прошлая неделя уже кончилась.
const WEDNESDAY = at('2027-01-13T12:00');
const MONDAY = at('2027-01-18T09:00');
const FRIDAY_9 = { weekday: 5, hour: 9 };
const TUESDAY_9 = { weekday: 2, hour: 9 };
const create = (now = WEDNESDAY, time = day) =>
  expectOk(CompanyWeekAr.create(COMPANY, now, time));
const span = (from: string, to: string, gatherAt: string) => ({
  ...{ from: `2027-01-${from}`, to: `2027-01-${to}` },
  gatherAt: at(`2027-01-${gatherAt}`),
});
/** Начать и обработать ближайшую. */
const gather = (week: CompanyWeekAr, now: number) => {
  expectOk(week.begin(now, day));
  const { from, to } = week.next(now, day);
  expect(week.isStarted).toBe(true);
  expectOk(week.finish(now));
  return [from, to];
};

describe('первый раз', () => {
  it('О114, О161: прошлой не собираем, ждём понедельника, 9:00', () => {
    const week = create();
    expect(week.uuid).toBe(COMPANY);
    expect(week.upTo).toBe('2027-01-10');
    expect(week.named).toBeUndefined();
    expectOk(week.begin(WEDNESDAY, day));
    expect(week.isStarted).toBe(false);
    expect(week.next(WEDNESDAY, day)).toEqual(span('11', '17', '18T09:00'));
    expect(gather(week, MONDAY)).toEqual(['2027-01-11', '2027-01-17']);
  });

  it('час недели настал в этот миг — она прошлая; за миг до — ещё нет', () => {
    expect(create(MONDAY).upTo).toBe('2027-01-17');
    expect(create(MONDAY - 1).upTo).toBe('2027-01-10');
  });

  it('записано по схеме и читается тем же', () => {
    const week = create();
    expectOk(week.setTime(FRIDAY_9, ANNA, WEDNESDAY, day));
    expectOk(week.begin(at('2027-01-15T09:00'), day));
    const row = week.snapshot();
    expect(v.parse(CompanyWeekArDef.state, row)).toEqual(row);
    expect(CompanyWeekAr.restore(row).named).toEqual({
      ...{ ...FRIDAY_9, by: ANNA, at: WEDNESDAY },
    });
  });
});

describe('с какой недели отчёты из дел', () => {
  it('с первой обработанной; прежние — словами, и пока её собирают — тоже', () => {
    const week = create();
    const [past, first, next] = [
      { from: '2027-01-04', to: '2027-01-10' },
      { from: '2027-01-11', to: '2027-01-17' },
      { from: '2027-01-18', to: '2027-01-24' },
    ];
    const isOfDeeds = () =>
      [past, first, next].map((one) => week.isOfDeeds(one));
    expectOk(week.begin(MONDAY, day));
    expect(isOfDeeds()).toEqual([false, false, false]);
    expectOk(week.finish(MONDAY));
    expect(isOfDeeds()).toEqual([false, true, true]);
    gather(week, at('2027-01-25T09:00'));
    expect(isOfDeeds()).toEqual([false, true, true]);
    const row = week.snapshot();
    expect(v.parse(CompanyWeekArDef.state, row)).toEqual(row);
  });
});

describe('смена расписания', () => {
  it('О115: понедельник на пятницу — четыре дня, дальше по семь', () => {
    const week = create();
    expectOk(week.setTime(FRIDAY_9, ANNA, WEDNESDAY, day));
    expect(week.next(WEDNESDAY, day)).toEqual(span('11', '14', '15T09:00'));
    expect(gather(week, at('2027-01-15T09:00'))[1]).toBe('2027-01-14');
    const next = week.next(at('2027-01-15T10:00'), day);
    expect(next).toEqual(span('15', '21', '22T09:00'));
  });

  it('О115: в среду на вторник — один день, и час уже прошёл', () => {
    const week = create();
    expectOk(week.setTime(TUESDAY_9, ANNA, WEDNESDAY, day));
    expect(week.next(WEDNESDAY, day)).toEqual(span('11', '11', '12T09:00'));
    const [from] = gather(week, WEDNESDAY);
    expect(from).toBe('2027-01-11');
    expect(week.next(WEDNESDAY, day)).toEqual(span('12', '18', '19T09:00'));
  });

  it('О115: дважды подряд — действует последнее, начало от сработавшего', () => {
    const week = create();
    expectOk(week.setTime(TUESDAY_9, ANNA, WEDNESDAY, day));
    expectOk(week.setTime(FRIDAY_9, BORIS, WEDNESDAY, day));
    expect(week.next(WEDNESDAY, day)).toEqual(span('11', '14', '15T09:00'));
    expect(week.named?.by).toBe(BORIS);
    expect(JSON.stringify(week.snapshot())).not.toContain(ANNA);
  });

  it('дважды подряд, второй раз — прежний день недели: недели прежние', () => {
    const week = create();
    expectOk(week.setTime(FRIDAY_9, ANNA, WEDNESDAY, day));
    expectOk(week.setTime({ weekday: 1, hour: 8 }, ANNA, WEDNESDAY, day));
    expect(week.next(WEDNESDAY, day)).toEqual(span('11', '17', '18T08:00'));
  });

  it('О115: вернули обычное — короткая до воскресенья, назвавшего нет', () => {
    const week = create();
    expectOk(week.setTime(FRIDAY_9, ANNA, WEDNESDAY, day));
    const friday = at('2027-01-15T10:00');
    gather(week, friday);
    expectOk(week.setTime(undefined, BORIS, friday, day));
    expect(week.named).toBeUndefined();
    expect(week.next(friday, day)).toEqual(span('15', '17', '18T09:00'));
  });

  it('вернули обычное при дне в 10:00 — всё равно с понедельника по воскресенье', () => {
    const late = { ...day, hour: 10 };
    const week = create(WEDNESDAY, late);
    expectOk(week.setTime(FRIDAY_9, ANNA, WEDNESDAY, late));
    expectOk(week.setTime(undefined, ANNA, WEDNESDAY, late));
    expect(week.next(WEDNESDAY, late)).toEqual(span('11', '17', '18T10:00'));
  });

  it.each([
    [8, span('11', '17', '18T08:00')],
    // День в 5:00 к четырём ещё не закрыт: неделя кончается субботой.
    [4, span('11', '16', '18T04:00')],
  ])('О115: сменили один час, на %i:00', (hour, next) => {
    const week = create();
    expectOk(week.setTime({ weekday: 1, hour }, ANNA, WEDNESDAY, day));
    expect(week.next(WEDNESDAY, day)).toEqual(next);
  });

  it('О115: на 18:00 сразу после сборки — собранная не сдвинулась', () => {
    const week = create();
    gather(week, MONDAY);
    expectOk(week.setTime({ weekday: 1, hour: 18 }, ANNA, MONDAY, day));
    expect(week.upTo).toBe('2027-01-17');
    expect(week.next(MONDAY, day)).toEqual(span('18', '24', '25T18:00'));
  });

  it('О115: час прошёл, а сборка не начата: сменили — эта начата по прежнему часу, новое встык', () => {
    const week = create();
    const now = MONDAY + 60_000;
    expectOk(week.setTime(FRIDAY_9, ANNA, now, day));
    expect(week.isStarted).toBe(true);
    expect(week.next(now, day)).toEqual(span('11', '17', '18T09:00'));
    expectOk(week.finish(now));
    expect(week.next(now, day)).toEqual(span('18', '21', '22T09:00'));
  });

  it('О115: час названного прошёл, прогона не было: сменили — прошедшая начата по нему', () => {
    const week = create();
    expectOk(week.setTime(FRIDAY_9, ANNA, WEDNESDAY, day));
    const now = at('2027-01-15T09:05');
    expectOk(week.setTime({ weekday: 5, hour: 18 }, ANNA, now, day));
    expect(week.isStarted).toBe(true);
    expect(week.next(now, day)).toEqual(span('11', '14', '15T09:00'));
    expectOk(week.finish(now));
    expect(week.next(now, day)).toEqual(span('15', '21', '22T18:00'));
  });

  it('О115: час настал в миг, когда назвали, — это ещё не обещание: последнее переложит', () => {
    const week = create();
    const now = at('2027-01-15T09:00');
    expectOk(week.setTime(FRIDAY_9, ANNA, now, day));
    expectOk(week.setTime({ weekday: 6, hour: 9 }, ANNA, now, day));
    expect(week.isStarted).toBe(false);
    expect(week.next(now, day)).toEqual(span('11', '15', '16T09:00'));
  });

  it.each([
    ['сменили один час', { weekday: 1, hour: 8 }, '18T08:00'],
    ['вернули обычное', undefined, '18T09:00'],
  ])(
    'О115: %s, он прошёл, сменили ещё раз — прошедшая начата',
    (_, time, hour) => {
      const week = create();
      expectOk(week.setTime(FRIDAY_9, ANNA, WEDNESDAY, day));
      expectOk(week.setTime(time, ANNA, WEDNESDAY, day));
      expect(week.snapshot().rules).toEqual([]);
      expectOk(week.setTime(FRIDAY_9, ANNA, MONDAY + 60_000, day));
      expect(week.isStarted).toBe(true);
      expect(week.next(MONDAY, day)).toEqual(span('11', '17', hour));
    },
  );

  it('О115: новое расписание прошло сразу у двух недель — начата первая, день не пропал', () => {
    const late = { ...day, hour: 10 };
    const week = create(WEDNESDAY, late);
    expectOk(week.setTime({ weekday: 1, hour: 9 }, ANNA, WEDNESDAY, late));
    for (const monday of ['2027-01-18T10:00', '2027-01-25T10:00']) {
      expectOk(week.begin(at(monday), late));
      expectOk(week.finish(at(monday)));
    }
    expect(week.upTo).toBe('2027-01-23');
    // Час дня сменили на 5:00; через неделю и час недели — тоже.
    const now = at('2027-02-01T06:00');
    expectOk(week.setTime({ weekday: 1, hour: 5 }, ANNA, now, day));
    const first = { from: '2027-01-24', to: '2027-01-24' };
    expect(week.isStarted).toBe(true);
    expect(week.next(now, day)).toMatchObject(first);
    expectOk(week.finish(now));
    const second = { from: '2027-01-25', to: '2027-01-31' };
    expect(week.next(now, day)).toMatchObject(second);
  });

  it('О161: стоял месяц, начатую дособрали и сменили день — собирают последнюю, а не первую после неё', () => {
    const week = create(at('2027-01-05T12:00'));
    const friday = { weekday: 5, hour: 20 };
    expectOk(week.setTime(friday, ANNA, at('2027-01-12T12:00'), day));
    expectOk(week.setTime(TUESDAY_9, ANNA, at('2027-02-10T12:00'), day));
    expectOk(week.finish(at('2027-02-10T13:10')));
    expect(week.upTo).toBe('2027-01-10');
    const now = at('2027-02-10T13:30');
    expectOk(week.setTime(friday, ANNA, now, day));
    expect(week.isStarted).toBe(false);
    expectOk(week.begin(now, day));
    expect(week.next(now, day)).toMatchObject({
      ...{ from: '2027-01-29', to: '2027-02-04' },
    });
  });

  it('О148: сменили, пока собирали, и ещё раз — собираемая прежняя', () => {
    const week = create();
    expectOk(week.begin(MONDAY, day));
    expectOk(week.setTime(FRIDAY_9, ANNA, MONDAY, day));
    expectOk(week.setTime(TUESDAY_9, ANNA, MONDAY, day));
    expect(week.next(MONDAY, day)).toEqual(span('11', '17', '18T09:00'));
    expectOk(week.finish(MONDAY));
    expect(week.next(MONDAY, day)).toEqual(span('18', '18', '19T09:00'));
  });

  it('сменили, пока собирали, — начало сборки прежнее', () => {
    const week = create();
    expectOk(week.begin(MONDAY, day));
    const { started } = week.snapshot();
    expectOk(week.setTime(FRIDAY_9, ANNA, MONDAY + 3_600_000, day));
    expect(week.snapshot().started).toEqual(started);
  });

  it('О115: после недели в один день сменили снова — она на месте', () => {
    const week = create();
    expectOk(week.setTime(TUESDAY_9, ANNA, WEDNESDAY, day));
    gather(week, WEDNESDAY);
    expectOk(week.setTime({ weekday: 3, hour: 9 }, ANNA, WEDNESDAY, day));
    const single = { from: '2027-01-12', to: '2027-01-12' };
    expect(week.next(WEDNESDAY, day)).toMatchObject(single);
    gather(week, WEDNESDAY);
    expectOk(week.setTime(FRIDAY_9, ANNA, WEDNESDAY, day));
    expect(week.weekOf('2027-01-12')).toEqual(single);
    expect(week.weekOf('2027-01-13').from).toBe('2027-01-13');
  });

  it('О116: день сдвинули на 10:00 — недели прежние, ждём день', () => {
    const next = create().next(WEDNESDAY, { ...day, hour: 10 });
    expect(next).toEqual(span('11', '17', '18T10:00'));
  });

  it('О117: такое уже стоит — COMPANY_WEEK_TIME_SAME', () => {
    const week = create();
    const same = 'COMPANY_WEEK_TIME_SAME';
    expectErr(week.setTime(undefined, ANNA, WEDNESDAY, day), same);
    // Назвать обычные день и час — не повтор: теперь они названы.
    const usual = { weekday: 1, hour: 9 };
    expectOk(week.setTime(usual, ANNA, WEDNESDAY, day));
    expectErr(week.setTime(usual, BORIS, WEDNESDAY, day), same);
    expect(week.named?.by).toBe(ANNA);
    // Другой час в тот же день недели — уже не повтор.
    expectOk(week.setTime({ weekday: 1, hour: 18 }, BORIS, WEDNESDAY, day));
    expect(week.named).toMatchObject({ hour: 18, by: BORIS });
  });
});

describe('ход недели', () => {
  it('начатую второй раз не начинают: терпение считают от первого', () => {
    const week = create();
    expectOk(week.begin(MONDAY, day));
    const { started } = week.snapshot();
    expect(started?.at).toBe(MONDAY);
    expectOk(week.begin(MONDAY + 3_600_000, day));
    expect(week.snapshot().started).toEqual(started);
  });

  it('час следующей недели настал в этот миг — собираем уже её', () => {
    const week = create();
    const now = at('2027-01-25T09:00');
    expect(week.next(now - 1, day).to).toBe('2027-01-17');
    expect(week.next(now, day).to).toBe('2027-01-24');
  });

  it('О161: простой в две недели — только последняя, через старшую перешагнули', () => {
    const week = create();
    const now = at('2027-01-26T12:00');
    expect(week.next(now, day)).toEqual(span('18', '24', '25T09:00'));
    expectOk(week.begin(now, day));
    expect(week.upTo).toBe('2027-01-17');
    expectOk(week.finish(now));
    expect(week.upTo).toBe('2027-01-24');
  });
});

it.each([
  { weekday: 0, hour: 9 },
  { weekday: 8, hour: 9 },
  { weekday: 1.5, hour: 9 },
  { weekday: 1, hour: 24 },
])('%p схема не пустит', (time) => {
  const row = create().snapshot();
  const wrong = { ...row, named: { ...time, by: ANNA, at: WEDNESDAY } };
  expect(v.is(CompanyWeekArDef.state, wrong)).toBe(false);
});

describe('чего ждать от недели дня', () => {
  /** Срок ждать — через три с половиной часа после сборки. */
  const waited = (from: string, to: string, gatherAt: string) => {
    const week = span(from, to, gatherAt);
    return { ...week, waitUntil: week.gatherAt + 3.5 * HOUR };
  };
  const days = (from: string, to: string) => ({
    ...{ from: `2027-01-${from}`, to: `2027-01-${to}` },
  });
  const lastOfJanuary = {
    ...{ ...days('25', '31'), gatherAt: at('2027-02-01T09:00') },
    waitUntil: at('2027-02-01T12:30'),
  };
  const seen = (week: CompanyWeekAr, on: string, now: number) =>
    week.gatheringOf(`2027-01-${on}`, now, day);

  it('обработанная — только дни; ближайшая и дальняя — ещё и миги', () => {
    const week = create();
    expect(seen(week, '10', WEDNESDAY)).toEqual(days('04', '10'));
    expect(seen(week, '11', WEDNESDAY)).toEqual(waited('11', '17', '18T09:00'));
    expect(seen(week, '17', WEDNESDAY)).toEqual(waited('11', '17', '18T09:00'));
    expect(seen(week, '27', WEDNESDAY)).toEqual(lastOfJanuary);
    gather(week, MONDAY);
    expect(seen(week, '17', MONDAY)).toEqual(days('11', '17'));
  });

  it('начатая — со своими мигами, пока её не кончили', () => {
    const week = create();
    expectOk(week.begin(MONDAY, day));
    const now = MONDAY + 2 * HOUR;
    for (const on of ['11', '14', '17']) {
      expect(seen(week, on, now)).toEqual(waited('11', '17', '18T09:00'));
    }
    expect(seen(week, '10', now)).toEqual(days('04', '10'));
    expectOk(week.finish(now));
    expect(seen(week, '14', now)).toEqual(days('11', '17'));
  });

  it('О161: стоял две недели — пропущенной мигов нет, последней есть', () => {
    const week = create();
    const late = at('2027-01-25T10:00');
    expect(seen(week, '15', late)).toEqual(days('11', '17'));
    expect(seen(week, '20', late)).toEqual(waited('18', '24', '25T09:00'));
  });

  it('О161: начатая до простоя дособирается, пропущена та, что между', () => {
    const week = create();
    expectOk(week.begin(MONDAY, day));
    const late = MONDAY + 14 * 24 * HOUR;
    expect(seen(week, '15', late)).toEqual(waited('11', '17', '18T09:00'));
    expect(seen(week, '20', late)).toEqual(days('18', '24'));
    expect(seen(week, '27', late)).toEqual(lastOfJanuary);
  });

  it('сменили день недели — короткая, и следующая встык', () => {
    const week = create();
    expectOk(week.setTime(FRIDAY_9, ANNA, WEDNESDAY, day));
    expect(seen(week, '12', WEDNESDAY)).toEqual(waited('11', '14', '15T09:00'));
    expect(seen(week, '15', WEDNESDAY)).toEqual(waited('15', '21', '22T09:00'));
  });

  it('О148: сменили час у начатой — её миги прежние, у следующей новые', () => {
    const week = create();
    expectOk(week.begin(MONDAY, day));
    const evening = { weekday: 1, hour: 18 };
    expectOk(week.setTime(evening, ANNA, MONDAY + 1, day));
    const now = MONDAY + 2;
    expect(seen(week, '17', now)).toEqual(waited('11', '17', '18T09:00'));
    expect(seen(week, '18', now)).toEqual(waited('18', '24', '25T18:00'));
  });
});
