import { expect, it } from 'bun:test';
import { byDay } from './summary-view';

const summary = (uuid: string, day: string, to: number, goalId?: string) =>
  ({ uuid, day, to, place: { polisId: 'site', goalId } }) as never;

it('порядок итогов: день, конец, полис раньше целей, id — откуда ни начни', () => {
  const inOrder = [
    summary('ж', '2027-01-09', 9, 'goal'),
    summary('е', '2027-01-10', 1, 'goal'),
    summary('д', '2027-01-10', 2),
    summary('а', '2027-01-10', 2, 'goal'),
    summary('б', '2027-01-10', 2, 'other'),
    summary('в', '2027-01-11', 0),
  ];
  for (const start of inOrder.keys()) {
    const turned = [...inOrder.slice(start), ...inOrder.slice(0, start)];
    expect(turned.toSorted(byDay)).toEqual(inOrder);
    expect(turned.toReversed().toSorted(byDay)).toEqual(inOrder);
  }
});
