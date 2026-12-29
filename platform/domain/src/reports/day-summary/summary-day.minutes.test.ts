import { describe, expect, it } from 'bun:test';
import {
  ANN,
  BORIS,
  clock,
  compose,
  goal,
  LONG,
  polis,
  silent,
  work,
} from './summary-day.fixture';
import type { DayRecord, Place } from './summary-place';

// Минуты итога — сумма по общим отчётам приложений; ни люди, ни модель не при чём.

const CO = polis('co', 'company', 'Мастерская');
const SCHOOL = polis('school', 'department', 'Школа', 'co');
const [ONE, TWO, THREE] = ['one', 'two', 'three'].map((id) =>
  polis(id, 'project', `Поток ${id}`, 'school'),
) as [Place, Place, Place];
const LESSON = goal('lesson', 'Урок 1', 'one');
const PLACES = [CO, SCHOOL, ONE, TWO, THREE, LESSON];

/** Общий отчёт школы; минут не назвали — поля нет. */
const told = (
  at: Place,
  minutes?: number,
  text = `Занимались: ${at.name}`,
): DayRecord => ({
  ...work(`r-${at.name}`, at, clock(12), { app: 'school', text }),
  ...{ kind: 'report', minutes },
});
const marked = { marked: ['school'] };

describe('SummaryDay — минуты', () => {
  it('О97: общий отчёт к потоку покрывает отчёт о цели в нём: 90, а не 150', () => {
    const { summaries } = compose(PLACES, [told(ONE, 90), told(LESSON, 60)]);
    expect(summaries.get('one')?.minutes).toBe(90);
  });

  it('два общих отчёта к одному месту — складываются', () => {
    const more = { ...told(ONE, 30, 'Вечером'), id: 'ещё', app: 'u7-dev' };
    const { summaries } = compose(PLACES, [told(ONE, 90), more]);
    expect(summaries.get('one')?.minutes).toBe(120);
  });

  it('О98: помеченное — 90, 30 и без минут: 120, и столько же уровнем выше', () => {
    const records = [told(ONE, 90), told(TWO, 30), told(THREE)];
    const { summaries } = compose(PLACES, records, undefined, marked);
    expect(summaries.get('school')).toMatchObject({ made: 'list' });
    expect(summaries.get('three')?.minutes).toBeUndefined();
    expect(summaries.get('school')?.minutes).toBe(120);
    expect(summaries.get('co')?.minutes).toBe(120);
  });

  it('не назвал никто — минут нет, а не ноль', () => {
    const records = [told(ONE), told(TWO)];
    for (const passed of [{}, marked]) {
      const { summaries } = compose(PLACES, records, undefined, passed);
      expect(summaries.get('co')?.entered).toHaveLength(2);
      for (const { minutes } of summaries.values()) {
        expect(minutes).toBeUndefined();
      }
    }
  });

  it('О99: у потока только отчёты о студентах — «Данных нет», минут нет', () => {
    const about = { ...told(LESSON), personId: BORIS };
    const passed = { marked: ['one'] };
    const { summaries } = compose(PLACES, [about], undefined, passed);
    expect(summaries.get('one')).toMatchObject({ made: 'none' });
    expect(summaries.get('one')?.minutes).toBeUndefined();
  });

  it('О112: минуты у людей — сумма, люди и посылка модели те же, где бы ни стояли', () => {
    const own = work('w1', SCHOOL, clock(8), { personId: ANN, text: LONG });
    const about = (at: Place, minutes?: number) => ({
      ...told(at, minutes, `Урок сдан: ${at.name}`),
      ...{ id: `о Борисе-${at.name}`, personId: BORIS },
    });
    const day = (minutes?: number) => [
      ...[told(ONE, 90), told(TWO, 30), own],
      ...[ONE, LESSON, THREE, SCHOOL, CO].map((at) => about(at, minutes)),
    ];
    for (const passed of [{}, marked, { marked: ['three'] }]) {
      const [timed, bare] = [day(45), day()].map((records) =>
        compose(PLACES, records, undefined, passed),
      );
      expect(timed?.summaries.get('co')?.minutes).toBe(120);
      expect(timed?.summaries.get('three')?.minutes).toBeUndefined();
      expect(timed?.summaries).toEqual(bare?.summaries as never);
      expect(timed?.raw).toEqual(bare?.raw as string[]);
    }
  });

  it('О100: от модели, перечнем и как есть — сумма одна', () => {
    const own = work('w1', SCHOOL, clock(8), { personId: ANN, text: LONG });
    const two = [told(ONE, 90), told(TWO, 30)];
    const all = [...two, own];
    const model = compose(PLACES, all).summaries;
    const listed = compose(PLACES, all, silent, { giveUp: true }).summaries;
    const asIs = compose(PLACES, [told(ONE, 120)]).summaries;
    const read = [model, listed, asIs].map((day) => {
      const { made, minutes } = day.get('school') ?? {};
      return [made, minutes, day.get('co')?.minutes];
    });
    expect(read).toEqual([
      ['model', 120, 120],
      ['list', 120, 120],
      ['app', 120, 120],
    ]);
  });

  it('под рассказом приложения вложенный полис складывается с ним выше', () => {
    const { summaries } = compose(PLACES, [told(SCHOOL, 15), told(ONE, 90)]);
    expect(summaries.get('school')?.minutes).toBe(15);
    expect(summaries.get('co')?.minutes).toBe(105);
  });

  it('пометили собранное — выше идут минуты присланного', () => {
    const own = work('w1', SCHOOL, clock(8), { personId: ANN, text: LONG });
    const records = [told(ONE, 90), told(TWO, 30), own];
    const ready = new Map(compose(PLACES, records).summaries);
    ready.delete('co');
    const after = compose(PLACES, records, undefined, { ...marked, ready });
    expect(after.summaries.get('co')).toMatchObject({
      ...{ made: 'list', minutes: 120 },
    });
  });

  it('О101: посылка модели с минутами и без — одинакова', () => {
    const own = work('w1', SCHOOL, clock(8), { personId: ANN, text: LONG });
    const [timed, bare] = [
      [told(ONE, 90), told(TWO, 30), own],
      [told(ONE), told(TWO), own],
    ].map((records) => compose(PLACES, records).raw);
    expect(timed?.length).toBeGreaterThan(0);
    expect(timed).toEqual(bare as string[]);
  });
});
