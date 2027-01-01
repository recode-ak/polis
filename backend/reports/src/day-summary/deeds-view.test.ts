import { describe, expect, it } from 'bun:test';
import type { PlaceDeeds } from '@polis/domain/reports';
import { deedsView, goalsOfDeeds, peopleOfDeeds } from './deeds-view';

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

describe('строки проектов в структуре дня компании', () => {
  const rowOf = (polisId: string) => ({
    ...{ polisId, goalId: `дело ${polisId}`, count: 1, goalsTotal: 1 },
    state: { step: 'submitted' as const, at: 1, people: [`сдал ${polisId}`] },
    goals: [
      {
        ...{ goalId: `цель ${polisId}`, count: 1 },
        state: { step: 'started' as const, at: 1, people: [`вёл ${polisId}`] },
      },
    ],
  });
  const deeds: PlaceDeeds = {
    projects: [rowOf('а'), rowOf('б')],
    goals: [{ goalId: 'своя', state: { step: 'next', at: 1 }, count: 0 }],
    blockers: [
      { polisId: 'а', goalId: 'у помехи', text: 'нет', day: '2027-01-11' },
    ],
  };

  it('люди и цели — и из них', () => {
    expect(peopleOfDeeds(deeds)).toEqual([
      ...['сдал а', 'вёл а', 'сдал б', 'вёл б'],
    ]);
    expect(goalsOfDeeds(deeds).toSorted()).toEqual(
      [
        ...['своя', 'у помехи', 'дело а', 'дело б', 'цель а', 'цель б'],
      ].toSorted(),
    );
    expect(goalsOfDeeds({})).toEqual([]);
  });

  it('с именами; видны двадцать, прочие числом', () => {
    const person = (personId: string) => ({ personId, name: 'Вера' });
    const places = new Map([
      ['а', 'Сайт'],
      ['цель а', 'Оплата'],
    ]);
    const projects = ['а', ...Array.from({ length: 21 }, (_, i) => `п${i}`)];
    const names = { places, names: { person } } as never;
    const view = deedsView({ projects: projects.map(rowOf) }, names);
    expect(view.projects).toHaveLength(20);
    expect(view.moreProjects).toBe(2);
    expect(view.projects?.[0]).toMatchObject({
      polis: { polisId: 'а', name: 'Сайт' },
      state: { people: [{ personId: 'сдал а', name: 'Вера' }] },
      goals: [{ goal: { projectId: 'цель а', name: 'Оплата' } }],
    });
    expect(deedsView({}, names).projects).toBeUndefined();
  });
});
