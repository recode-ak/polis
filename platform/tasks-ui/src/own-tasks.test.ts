import { describe, expect, it } from 'bun:test';
import { OwnTasks } from './own-tasks';
import { APP, dec, errand, listed, POLIS, SCHOOL } from './tasks-ui.fixture';

describe('Свои задачи приложения', () => {
  it.each([
    ['закрытого', { closed: { at: dec(2), basis: 'решили' } }],
    ['вложенного', { parentId: SCHOOL.polisId }],
  ])('поручения своего %s полиса видны', (_, over) => {
    const own = new OwnTasks(APP, [listed(POLIS, { ownerApp: APP, ...over })]);

    expect(own.has(errand('своя'))).toBe(true);
  });

  it('вложенный полис хозяина не наследует', () => {
    const own = new OwnTasks(APP, [
      listed(SCHOOL, { ownerApp: APP }),
      listed(POLIS, { parentId: SCHOOL.polisId }),
    ]);

    expect(own.has(errand('ничья'))).toBe(false);
  });
});
