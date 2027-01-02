import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import { at, BORIS, DeedsStand, on, VERA } from './deeds.fixture';
import { DeedsField } from './deeds.state';
import { projectRowOf } from './project-row';

const DUE = '2027-02-01';

describe('projectRowOf: строка из записанного', () => {
  it('та же, что у компании: и цель из «Текущих», и тихие и прежние цели', () => {
    const of = new DeedsStand().week();
    const shop = of.polis('project', 'Лавка', of.company, { due: DUE });
    of.goal('Прежняя', { closed: { at: on(3), by: VERA } });
    of.goal('Тихая');
    const live = of.goal('Каталог');
    of.note(live, 'Ждём', at(10), { blocker: 'Ждём' });
    of.done(of.site, 'Домен', at(11));
    const inside = { in: of.company };
    const small = of.goal('Отпуск', { ...inside, current: true, due: DUE });
    of.done(small, 'Билеты', at(12));
    const outer = of.goal('Курс', inside);
    const started = { at: on(2), by: BORIS };
    of.note(
      of.goal('Глава', { ...inside, goalId: outer, started }),
      'Да',
      at(9),
    );

    const rows = of.of(of.company).projects ?? [];
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      const { polisId, goalId, due } = row;
      const stored = v.parse(DeedsField, of.of(goalId ?? polisId)) ?? {};
      expect(projectRowOf({ polisId, goalId }, due, stored)).toEqual(row);
    }
    expect(of.row(of.site)?.goalsTotal).toBe(3);
    expect(of.row(shop)).toEqual({ polisId: shop, due: DUE, goalsTotal: 0 });
    expect(of.row(small)).toMatchObject({ current: true, count: 1 });
    expect(of.row(outer)).toMatchObject({ count: 1, goalsTotal: 1 });
  });
});
