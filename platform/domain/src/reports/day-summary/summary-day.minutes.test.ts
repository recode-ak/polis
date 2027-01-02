import { describe, expect, it } from 'bun:test';
import { at, BORIS, DeedsStand } from '../deeds/deeds.fixture';
import { compose } from './summary-day.fixture';

// Минуты итога — сумма по общим отчётам приложений; люди ни при чём.

/** Подразделение «Школа» с тремя потоками, в первом — урок. */
function school() {
  const of = new DeedsStand();
  const dep = of.polis('department', 'Школа', of.company);
  const [one, two, three] = ['Первый', 'Второй', 'Третий'].map((name) =>
    of.polis('project', name, dep),
  ) as [string, string, string];
  const lesson = of.goal('Урок 1', { in: one });
  return { of, dep, one, two, three, lesson };
}
const minutesOf = (of: DeedsStand, ...ids: string[]) => {
  const day = compose(of);
  return ids.map((id) => day.get(id)?.minutes);
};

describe('composeDay — минуты', () => {
  it('О97: общий отчёт к потоку покрывает отчёт о цели в нём: 90, а не 150', () => {
    const { of, dep, one, lesson } = school();
    of.send(one, 'Поток', { minutes: 90 });
    of.send(lesson, 'Урок', { minutes: 60 });
    expect(minutesOf(of, lesson, one, dep, of.company)).toEqual([
      ...[60, 90, 90, 90],
    ]);
  });

  it('рассказ об ушедшей цели — рядом с рассказом о полисе второй раз не считается', () => {
    const { of, one } = school();
    of.send(one, 'Поток', { minutes: 90 });
    of.send(one, 'Касса', { minutes: 60, gone: 'Касса' });
    expect(minutesOf(of, one, of.company)).toEqual([90, 90]);
  });

  it('два общих отчёта к одному месту — складываются', () => {
    const { of, one } = school();
    of.send(one, 'Утром', { minutes: 90 });
    of.send(one, 'Вечером', { minutes: 30, app: 'u7-dev' });
    expect(minutesOf(of, one)).toEqual([120]);
  });

  it('О98: помеченное — 90, 30 и без минут: 120, и столько же уровнем выше', () => {
    const { of, dep, one, two, three } = school();
    of.mark(dep);
    of.send(one, 'Первый', { minutes: 90 });
    of.send(two, 'Второй', { minutes: 30 });
    of.send(three, 'Третий');
    expect(minutesOf(of, dep, of.company, three)).toEqual([
      ...[120, 120, undefined],
    ]);
  });

  it('О100: сложено из дел — сумма та же', () => {
    const { of, dep, one, two } = school();
    of.send(one, 'Первый', { minutes: 90 });
    of.send(two, 'Второй', { minutes: 30 });
    of.note(dep, 'Созвонились', at(8));
    const day = compose(of);
    expect(day.get(dep)).toMatchObject({ made: 'deeds', minutes: 120 });
    expect(day.get(of.company)?.minutes).toBe(120);
  });

  it('не назвал никто — минут нет, а не ноль', () => {
    for (const isMarked of [false, true]) {
      const { of, dep, one, two } = school();
      if (isMarked) of.mark(dep);
      of.send(one, 'Первый');
      of.send(two, 'Второй');
      const day = compose(of);
      expect(day.get(of.company)?.entered).toHaveLength(2);
      for (const { minutes } of day.values()) expect(minutes).toBeUndefined();
    }
  });

  it('О112: минуты отчёта о человеке в сумму не идут, где бы он ни стоял', () => {
    for (const marked of ['', 'dep', 'three'] as const) {
      const { of, ...at } = school();
      if (marked) of.mark(at[marked]);
      of.send(at.one, 'Первый', { minutes: 90 });
      of.send(at.two, 'Второй', { minutes: 30 });
      for (const id of [...Object.values(at), of.company]) {
        of.send(id, `Урок сдан ${id}`, { personId: BORIS, minutes: 45 });
      }
      expect(minutesOf(of, of.company, at.dep, at.three)).toEqual([
        ...[120, 120, undefined],
      ]);
    }
  });

  it('под рассказом о подразделении проект внутри складывается с ним выше', () => {
    const { of, dep, one } = school();
    of.send(dep, 'Школа', { minutes: 15 });
    of.send(one, 'Первый', { minutes: 90 });
    expect(minutesOf(of, dep, of.company)).toEqual([15, 105]);
  });
});
