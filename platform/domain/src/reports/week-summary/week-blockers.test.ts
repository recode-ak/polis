import { describe, expect, it } from 'bun:test';
import { weekBlockers } from './week-blockers';
import { dayOf, PAY, REFUND } from './week-blockers.fixture';

const day = (weekday: number, text?: string, topic?: string, place = PAY) =>
  dayOf(place, weekday, 'Работали.', {
    blockers: text ? [{ text, topic }] : [],
  });
const seen = (...about: Parameters<typeof weekBlockers>) =>
  weekBlockers(...about).map((b) => [b.text, b.day, b.maybeCleared?.day]);

describe('weekBlockers', () => {
  it('О142: слово в слово о том же — одна, с последним днём', () => {
    const days = [day(1, 'Нет чека', 'Чеки'), day(5, 'Нет чека', 'Чеки')];
    expect(seen(days)).toEqual([['Нет чека', '2027-01-15', undefined]]);
  });

  it('те же слова о другой теме или другом месте — разные помехи', () => {
    const days = [
      day(1, 'Ждём', 'Чеки'),
      day(2, 'Ждём', 'Касса'),
      day(3, 'Ждём', 'Чеки', REFUND),
    ];
    expect(seen(days)).toHaveLength(3);
  });

  it('О142: позже в той же теме записали без неё — живая: сняли ли, не видно', () => {
    const days = [day(1, 'Нет чека', 'Чеки'), day(3, 'Нет кассы', 'Чеки')];
    expect(seen(days)).toEqual([
      ['Нет кассы', '2027-01-13', undefined],
      ['Нет чека', '2027-01-11', undefined],
    ]);
  });

  it('помеченную днём назвали снова — опять живая', () => {
    const maybeCleared = { kind: 'work' as const, id: 'e' };
    const marked = dayOf(PAY, 1, 'Работали.', {
      blockers: [{ text: 'Нет чека', topic: 'Чеки', maybeCleared }],
    });
    expect(seen([marked, day(5, 'Нет чека', 'Чеки')])).toEqual([
      ['Нет чека', '2027-01-15', undefined],
    ]);
  });

  it('помеченная ещё днём остаётся с его записью; живые — раньше', () => {
    const maybeCleared = { kind: 'work' as const, id: 'e' };
    const marked = dayOf(PAY, 5, 'Работали.', {
      blockers: [{ text: 'Нет чека', topic: 'Чеки', maybeCleared }],
    });
    const days = [marked, day(1, 'Нет кассы', 'Касса'), day(6)];
    const found = weekBlockers(days);
    expect(found.map((b) => b.text)).toEqual(['Нет кассы', 'Нет чека']);
    expect(found[1]?.maybeCleared).toEqual({
      ...{ day: '2027-01-15', entry: maybeCleared },
    });
  });
});
