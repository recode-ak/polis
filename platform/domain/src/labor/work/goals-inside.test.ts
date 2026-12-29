import { expect, it } from 'bun:test';
import { goalsInside } from './goals-inside';

const deals = [
  { projectId: 'внук', goalId: 'вторая' },
  { projectId: 'внешняя' },
  { projectId: 'первая', goalId: 'внешняя' },
  { projectId: 'вторая', goalId: 'внешняя' },
  { projectId: 'соседняя' },
  { projectId: 'чужая', goalId: 'соседняя' },
];

it('всё внутри на любой глубине; самой цели и соседних нет', () => {
  const inside = (id: string) => new Set(goalsInside(id, deals));
  expect(inside('внешняя')).toEqual(new Set(['первая', 'вторая', 'внук']));
  expect(inside('вторая')).toEqual(new Set(['внук']));
  expect(inside('внук')).toEqual(new Set());
});
