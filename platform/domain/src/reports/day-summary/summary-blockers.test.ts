import { describe, expect, it } from 'bun:test';
import { openBlockers, rankedBlockers } from './summary-blockers';
import { PAY, REFUND, work } from './summary-day.fixture';

describe('openBlockers', () => {
  const told = (id: string, at: number, blocker?: string, topic = 'Чеки') =>
    work(id, PAY, at, { topic, text: id, blocker });
  const seen = (...day: Parameters<typeof openBlockers>[0][number][]) =>
    openBlockers(day).map((b) => [b.text, b.at, b.maybeCleared?.id]);

  it('О91: позже по той же теме в том же месте записали без помехи — «возможно, снята»', () => {
    const day = [
      told('a', 1, 'Нет чека'),
      work('b', REFUND, 2, { topic: 'Чеки', text: 'Б' }),
    ];
    expect(seen(...day)).toEqual([['Нет чека', 1, undefined]]);
    const later = [told('c', 3, undefined, ' чеки '), told('d', 4)];
    expect(seen(...day, ...later)).toEqual([['Нет чека', 1, 'd']]);
    expect(openBlockers([...day, ...later])[0]?.maybeCleared).toEqual({
      ...{ kind: 'work', id: 'd' },
    });
  });

  it('О91: по теме повторили ту же помеху — одна, последняя, без пометки', () => {
    const day = [told('a', 1, 'Нет чека'), told('b', 2)];
    const again = told('c', 3, 'Нет чека');
    expect(seen(...day, again)).toEqual([['Нет чека', 3, undefined]]);
  });

  it('О91: по теме назвали другую — прежняя жива, пока не записали без помехи', () => {
    const day = [told('a', 1, 'Нет чека'), told('b', 2, 'Нет кассы')];
    expect(seen(...day)).toEqual([
      ['Нет чека', 1, undefined],
      ['Нет кассы', 2, undefined],
    ]);
    expect(seen(...day, told('c', 3)).map(([, , by]) => by)).toEqual([
      ...['c', 'c'],
    ]);
  });

  it('темы нет — помеху ничто не заменяет', () => {
    const day = [1, 2].map((at) =>
      work(`w${at}`, PAY, at, { text: 'А', blocker: `Помеха ${at}` }),
    );
    expect(openBlockers(day)).toHaveLength(2);
  });
});

describe('rankedBlockers', () => {
  const at = (id: string, at: number, text = `${id} ${at}`) => ({
    ...{ polisId: 'co', goalId: id, at, text },
  });

  it('по одной от места, потом по второй; живые раньше помеченных', () => {
    const cleared = {
      ...at('calm', 9),
      maybeCleared: { kind: 'work' as const, id: 'x' },
    };
    const loud = [1, 2, 3].map((n) => at('loud', n));
    const ranked = rankedBlockers([cleared, ...loud, at('calm', 0)]);
    expect(ranked.map((b) => b.at)).toEqual([3, 0, 2, 1, 9]);
  });

  it('слово в слово об одном месте — раз, о разных — две', () => {
    const same = ['a', 'a', 'b'].map((id, i) => at(id, i, 'Нет ключей'));
    expect(rankedBlockers(same).map((b) => b.at)).toEqual([2, 1]);
  });

  it('теми же словами о разных темах — две помехи', () => {
    const same = ['Договор', 'Касса', 'Касса'].map((topic, i) => ({
      ...at('a', i, 'Ждём ответа'),
      topic,
    }));
    expect(rankedBlockers(same).map((b) => b.at)).toEqual([2, 0]);
  });
});
