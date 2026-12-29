import { describe, expect, it } from 'bun:test';
import { dayOf, noon, PAY, REFUND } from './summary-week.fixture';
import { weekBlockers } from './week-blockers';

const day = (weekday: number, text?: string, topic?: string, place = PAY) =>
  dayOf(place, weekday, 'Работали.', {
    blockers: text ? [{ text, topic }] : [],
  });
/** Запись о работе; она вошла в день с тем же номером. */
const record = (
  weekday: number,
  topic?: string,
  blocker?: string,
  at = PAY,
) => {
  const { polisId, goalId } = at;
  const id = `${goalId}-${weekday}`;
  const ref = { kind: 'work' as const, id, polisId, goalId };
  return { ...ref, at: noon(weekday), topic, blocker };
};
const seen = (...about: Parameters<typeof weekBlockers>) =>
  weekBlockers(...about).map((b) => [b.text, b.day, b.maybeCleared?.day]);

describe('weekBlockers', () => {
  it('О142: слово в слово о том же — одна, с последним днём', () => {
    const days = [day(1, 'Нет чека', 'Чеки'), day(5, 'Нет чека', 'Чеки')];
    expect(seen(days, [])).toEqual([['Нет чека', '2027-01-15', undefined]]);
  });

  it('те же слова о другой теме или другом месте — разные помехи', () => {
    const days = [
      day(1, 'Ждём', 'Чеки'),
      day(2, 'Ждём', 'Касса'),
      day(3, 'Ждём', 'Чеки', REFUND),
    ];
    expect(seen(days, [])).toHaveLength(3);
  });

  it('О142: по теме в другой день записали без неё — помечена последней такой записью', () => {
    const days = [day(1, 'Нет чека', 'Чеки'), day(3), day(4)];
    const records = [record(3, 'чеки'), record(4, 'Чеки ')];
    expect(weekBlockers(days, records)[0]?.maybeCleared).toEqual({
      ...{ day: '2027-01-14', entry: { kind: 'work', id: 'pay-4' } },
    });
  });

  it('не помечают: тот же день, раньше, другая тема, другое место, другая помеха, без темы', () => {
    const days = [
      day(1),
      day(2, 'Нет чека', 'Чеки'),
      day(3),
      day(3, '', '', REFUND),
    ];
    const live = [['Нет чека', '2027-01-12', undefined]];
    for (const one of [
      ...[record(1, 'Чеки'), record(2, 'Чеки'), record(3, 'Касса')],
      ...[record(3, 'Чеки', '', REFUND), record(3, 'Чеки', 'Нет кассы')],
      record(3),
    ]) {
      expect(seen(days, [one])).toEqual(live as never);
    }
    const noTopic = [day(1, 'Нет чека'), day(3)];
    expect(seen(noTopic, [record(3)])[0]?.[2]).toBeUndefined();
  });

  it('запись, не вошедшая ни в один день, ничего не снимает: в неделе её нет', () => {
    const days = [day(1, 'Нет чека', 'Чеки')];
    expect(seen(days, [record(3, 'Чеки')])[0]?.[2]).toBeUndefined();
  });

  it('повторили после записи без неё — снова живая', () => {
    const days = [
      day(1, 'Нет чека', 'Чеки'),
      day(3),
      day(5, 'Нет чека', 'Чеки'),
    ];
    expect(seen(days, [record(3, 'Чеки')])).toEqual([
      ['Нет чека', '2027-01-15', undefined],
    ]);
  });

  it('помеченная ещё днём остаётся с его записью; живые — раньше', () => {
    const maybeCleared = { kind: 'work' as const, id: 'e' };
    const marked = dayOf(PAY, 5, 'Работали.', {
      blockers: [{ text: 'Нет чека', topic: 'Чеки', maybeCleared }],
    });
    const days = [marked, day(1, 'Нет кассы', 'Касса'), day(6)];
    const found = weekBlockers(days, [record(6, 'Чеки')]);
    expect(found.map((b) => b.text)).toEqual(['Нет кассы', 'Нет чека']);
    expect(found[1]?.maybeCleared).toEqual({
      ...{ day: '2027-01-15', entry: maybeCleared },
    });
  });
});
