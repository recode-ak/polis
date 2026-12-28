import { describe, expect, it } from 'bun:test';
import { stillWaits } from './still-waits';
import { appTask, dec, errand, IVAN, offered, PETR } from './tasks-ui.fixture';

const taken = {
  assignee: { person: PETR, how: 'taken', at: dec(21), left: false },
} as const;
const people = [
  { person: IVAN, left: false, declinedAt: dec(21) },
  { person: PETR, left: false },
];

describe('Ждёт ли задача этого человека', () => {
  it.each([
    ['он исполнитель', errand('а'), true],
    ['он в списке, никто не взял', offered('а'), true],
    ['задача приложения', appTask('а'), true],
    ['взял другой', offered('а', taken), false],
    ['поручили другому', errand('а', taken), false],
    ['он отказался', offered('а', { people }), false],
    ['закрыта', errand('а', { closed: { at: dec(28) } }), false],
  ])('%s — %p', (_, task, waits) => {
    expect(stillWaits(task, IVAN.personId)).toBe(waits);
  });
});
