import { describe, expect, it } from 'bun:test';
import { SensitiveMask } from 'dmg-core';
import * as v from 'valibot';
import { at, BORIS, DeedsStand, on, VERA } from './deeds.fixture';
import { DeedsField } from './deeds.state';

/** Все поля сразу: проект, цель с вложенными, задачи, темы, помехи, рассказ. */
const stand = () => {
  const of = new DeedsStand();
  const catalog = of.goal('Каталог', { due: '2027-02-01', current: true });
  const started = { at: on(2), by: BORIS };
  const submitted = { at: at(9), by: BORIS };
  of.goal('Поиск', { goalId: catalog, started, submitted });
  const lesson = of.goal('Урок');
  of.tell(lesson, 'Прошли урок');
  const old = of.goal('Прежняя', { closed: { at: on(5), by: VERA } });
  of.note(old, 'Поправили', at(9));
  of.task(catalog, 'Осталась', { agent: true });
  of.done(catalog, 'Готова', at(10));
  of.note(catalog, 'Сверили', at(11), { topic: 'План', blocker: 'Ждём' });
  of.note(of.site, 'Переезд', at(11));
  of.done(of.site, 'Домен', at(12), { closed: { at: at(12), by: VERA } });
  return of;
};

describe('DeedsField: что хранит запись итога', () => {
  it('структура каждого места проходит схему без потерь', () => {
    const found = [...stand().all().values()];
    expect(found).toHaveLength(5);
    for (const { deeds } of found) {
      expect(v.parse(DeedsField, deeds)).toEqual(deeds);
    }
  });

  it('поле необязательное, а незнакомое внутри — отказ, а не потеря', () => {
    expect(v.parse(DeedsField, undefined)).toBeUndefined();
    const of = stand();
    const deeds = of.of(of.site);
    expect(v.is(DeedsField, { ...deeds, mood: 'хорошо' })).toBe(false);
    const [first, ...rest] = deeds.goals ?? [];
    const goals = [{ ...first, mood: 'хорошо' }, ...rest];
    expect(v.is(DeedsField, { ...deeds, goals })).toBe(false);
  });

  it('слова людей в журнал операций не идут', () => {
    const of = stand();
    const schema = v.strictObject({ deeds: DeedsField });
    const said = new SensitiveMask().apply(schema, { deeds: of.of(of.site) });
    expect(said).toEqual({ deeds: '[redacted]' });
  });
});
