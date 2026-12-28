import { describe, expect, it } from 'bun:test';
import {
  judgedBlockers,
  openBlockers,
  rankedBlockers,
} from './summary-blockers';
import { goal, HARD_RECORDS, ORDER, STAFF, work } from './summary-day.fixture';

const topics = (blockers: ReturnType<typeof openBlockers>) =>
  blockers.map((b) => `${b.topic}${b.maybeCleared ? '?' : ''}`).join(', ');

describe('openBlockers', () => {
  it('позже по той же теме в том же месте записали без помехи — её нет', () => {
    const day = [
      work('a', ORDER, 1, { topic: 'Чеки', text: 'А', blocker: 'Нет чека' }),
      work('b', STAFF, 2, { topic: 'Чеки', text: 'Б' }),
    ];
    expect(openBlockers(day)).toHaveLength(1);
    const later = work('c', ORDER, 3, { topic: ' чеки ', text: 'В' });
    expect(openBlockers([...day, later])).toEqual([]);
  });

  it('темы нет — помеху ничто не заменяет', () => {
    const day = [1, 2].map((at) =>
      work(`w${at}`, ORDER, at, { text: 'А', blocker: `Помеха ${at}` }),
    );
    expect(openBlockers(day)).toHaveLength(2);
  });
});

describe('rankedBlockers', () => {
  const at = (id: string, at: number, text = `${id} ${at}`) => ({
    ...{ polisId: 'co', goalId: goal(id, id, 'co').goalId, at, text },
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
});

describe('judgedBlockers', () => {
  const proofs = HARD_RECORDS.filter((r) => r.goalId === ORDER.goalId);
  // П1 — «Приём денег», 9 ч; П2 — «Оплата», 7 ч; П3 — «Корзина», 5 ч.
  const blockers = rankedBlockers(openBlockers(proofs));
  const all = 'Приём денег, Оплата, Корзина';
  const kept = (drop: unknown, asked = blockers.length) =>
    topics(judgedBlockers(drop, { blockers, asked, proofs }));
  const drop = (blocker: unknown, by: unknown) => ({ blocker, by });

  it('О67: помечает лишь запись позже помехи', () => {
    expect(kept([drop('П3', 'З4')])).toBe(`${all}?`);
    expect(kept([drop('П1', 'З2')])).toBe(all);
    expect(kept([drop('П3', 'З1')])).toBe(all);
  });

  it('О67: неверный номер ничего не меняет', () => {
    for (const said of [
      ...[undefined, null, 'П3', [null], [drop('П9', 'З4')]],
      ...[[drop('П3', 'З9')], [drop('П3', 'З0')], [drop('П3', 'П3')]],
      ...[[drop(3, 4)], [drop('З4', 'П3')]],
    ]) {
      expect(kept(said)).toBe(all);
    }
  });

  it('модели показали не все — о прочих не слушаем', () => {
    expect(kept([drop('П3', 'З4')], 2)).toBe(all);
    expect(kept([drop('П1', 'П3')], 2)).toBe(all);
  });

  it('О68: повтор, как ни назови, — видна последняя', () => {
    const same = 'Приём денег, Корзина';
    expect(kept([drop('П2', 'П1')])).toBe(same);
    expect(kept([drop('П1', 'П2')])).toBe(same);
    expect(kept([drop('П1', 'П2'), drop('П2', 'П1')])).toBe(same);
  });

  it('пометили одну из повторов — помечена и другая, если запись позже обеих', () => {
    expect(kept([drop('П2', 'П1'), drop('П2', 'З4')])).toBe(
      'Корзина, Приём денег?',
    );
    // Живой повтор закрывает помеченный.
    expect(kept([drop('П3', 'П1'), drop('П3', 'З2')])).toBe(
      'Приём денег, Оплата',
    );
  });

  it('О68: последняя из повторов помечена, а прежняя жива — видна живая', () => {
    const day = [
      work('a', STAFF, 5, { topic: 'Вход', text: 'А', blocker: 'Нет ключа' }),
      work('b', ORDER, 7, { topic: 'Касса', text: 'Б', blocker: 'Ждём ключ' }),
      work('c', ORDER, 9, { topic: 'Ключ', text: 'Ключ пришёл' }),
    ];
    // П1 — «Касса», поздняя; П2 — «Вход», другого дела: её запись не снимает.
    const said = [drop('П1', 'П2'), drop('П1', 'З3')];
    const blockers = rankedBlockers(openBlockers(day));
    expect(topics(blockers)).toBe('Касса, Вход');
    const about = { blockers, asked: 2, proofs: day };
    expect(topics(judgedBlockers(said, about))).toBe('Вход');
  });

  it('пометка снизу выше не меняется', () => {
    const was = { kind: 'work' as const, id: 'раньше' };
    const marked = blockers.map((b) => ({ ...b, maybeCleared: was }));
    const said = { blockers: marked, asked: 3, proofs };
    const [first] = judgedBlockers([drop('П1', 'З4')], said);
    expect(first?.maybeCleared).toEqual(was);
  });
});
