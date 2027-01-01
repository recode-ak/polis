import { describe, expect, it } from 'bun:test';
import { peopleOfDeeds } from './deeds-view';

describe('peopleOfDeeds', () => {
  it('все, кого называет структура: имена спрашиваем разом', () => {
    const task = (personId?: string) => ({
      ...{ taskId: 't', text: 'задача', state: 'open' as const, personId },
    });
    const people = peopleOfDeeds({
      state: { step: 'submitted', at: 1, people: ['принимает'] },
      goals: [
        {
          goalId: 'g',
          state: { step: 'started', at: 1, people: ['ведёт'] },
          count: 0,
        },
        { goalId: 'h', state: { step: 'next', at: 1 }, count: 0 },
      ],
      tasks: {
        ...{ done: [task('закрыла')], open: [task('делает'), task()] },
        ...{ doneTotal: 1, total: 3 },
      },
      topics: [
        { topic: 'а', text: 'а', at: 1, count: 1, people: ['пишет'] },
        { topic: 'б', text: 'б', at: 1, count: 1 },
      ],
    });
    expect(people).toEqual([
      ...['принимает', 'ведёт', 'закрыла', 'делает', 'пишет'],
    ]);
    expect(peopleOfDeeds({})).toEqual([]);
  });
});
