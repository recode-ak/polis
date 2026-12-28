import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import * as v from 'valibot';
import { ProjectAr } from './project.ar';
import {
  create,
  LEADER,
  OLEG,
  T1,
  T2,
  T3,
  T4,
  TEAM,
  VERA,
  withStages,
} from './project.ar.fixture';
import { ProjectState, type WordsField } from './project.state';

// Вложенная цель, какой она лежит в хранилище. Ходы и дерево — в своих файлах.

const OUTER = testUuid('outer');
const said = (text: string, at: number) => ({ text, at });
const plain = { goalId: OUTER, order: 1, step: 'next' } as const;
const SUBMISSION = {
  ...{ record: 5, by: OLEG, at: T3 },
  ...{ ready: said('Макет', T3), where: said('figma', T3) },
};
const RETURNED = {
  ...{ record: 4, by: LEADER, at: T2, times: 1 },
  ...{ words: said('Нет цен', T2), basis: 'customer' as const },
  ...{ customer: 'Клиника', saidBy: 'Анна' },
};
/** Всё, что бывает у вложенной до закрытия. */
const full = {
  ...{ ...plain, check: 'Открыть с телефона', step: 'submitted' as const },
  ...{ started: { by: VERA, at: T1 } },
  ...{ submission: SUBMISSION, returned: RETURNED },
};
const base = () => ({ ...create().snapshot(), lastRecord: 5 });
const closed = { record: 6, by: LEADER, at: T4, words: said('Да', T4) };
const isState = (state: object) => v.is(ProjectState, state);

describe('Вложенная цель: состояние', () => {
  it.each([
    ['впереди, без «как проверить»', { nested: plain }],
    ['сдана после возврата', { nested: full }],
    [
      'принята со слов заказчика',
      {
        nested: {
          ...full,
          acceptance: { basis: 'customer', customer: 'Клиника', saidBy: 'А' },
        },
        ...{ state: 'completed', closed },
      },
    ],
    [
      'выполнило приложение, не начав и не сдав',
      {
        ...{ nested: plain, state: 'completed' },
        closed: { record: 6, app: 'open-school', at: T4 },
      },
    ],
    [
      'остановлена — на чём стояла, видно',
      {
        ...{ nested: full, state: 'stopped' },
        closed: { ...closed, words: undefined, reason: said('Нет', T4) },
      },
    ],
  ])('%s — годится', (_, extra) => {
    expect(isState({ ...base(), ...extra })).toBe(true);
  });

  const nested = plain;
  const [stage] = withStages(['Замысел']).snapshot().stages;
  it.each([
    ['свой полис', { nested, managerId: undefined, ownPolisId: TEAM }],
    ['«Текущие»', { nested, current: true }],
    ['свой заказчик', { nested, customer: 'Клиника' }],
    ['стадия в плане', { nested, stages: [stage] }],
    [
      'приёмка у открытой',
      { nested: { ...full, acceptance: { basis: 'own' } } },
    ],
    [
      'приёмка у остановленной',
      {
        ...{ nested: { ...full, acceptance: { basis: 'own' } } },
        ...{ state: 'stopped', closed },
      },
    ],
    ['хода нет', { nested: { ...plain, step: undefined } }],
    ['«принята» вместо хода', { nested: { ...plain, step: 'accepted' } }],
    ['незнакомое поле', { nested: { ...plain, weight: 1 } }],
  ])('%s — нет', (_, extra) => {
    expect(isState(base())).toBe(true);
    expect(isState({ ...base(), ...extra })).toBe(false);
  });
});

describe('Вложенная цель: слова и люди', () => {
  const goal = () => ProjectAr.restore({ ...base(), nested: full });

  it.each<readonly [number, WordsField, string, string]>([
    [5, 'ready', 'Макет', 'submission'],
    [5, 'where', 'figma', 'submission'],
    [4, 'words', 'Нет цен', 'returned'],
  ])('исправили запись %i, %s — новые и в самой цели', (...row) => {
    const [record, field, was, place] = row;
    const project = goal();
    const fix = { record, field, was, text: 'Точнее' };
    expectOk(project.correctWords(fix, VERA, T4));
    const words = { text: 'Точнее', at: T4 };
    expect(project.snapshot().nested).toMatchObject({
      [place]: { [field]: { ...words, previous: [{ text: was }] } },
    });
  });

  it('сдавший, вернувший и начавший — среди людей; ход стадий — не её', () => {
    const project = goal();
    expect(new Set(project.peopleIds())).toEqual(new Set([VERA, OLEG, LEADER]));
    expect(project.summary().lastMoveAt).toBeUndefined();
  });
});
