import { expect, it } from 'bun:test';
import { nextRecord } from './next-record';

it('номер — следующий за последним, и у записей подряд; рядом миг и автор', () => {
  const object = { name: 'u7', lastRecord: 4 };

  const said = [nextRecord(object, 'вера', 10), nextRecord(object, 'олег', 20)];

  expect(said).toEqual([
    { no: 5, at: 10, by: 'вера' },
    { no: 6, at: 20, by: 'олег' },
  ]);
  expect(object).toEqual({ name: 'u7', lastRecord: 6 });
});

it('записало приложение само — app вместо by', () => {
  const said = nextRecord({ lastRecord: 0 }, { app: 'open-school' }, 10);

  expect(said).toEqual({ no: 1, at: 10, app: 'open-school' });
  expect(said).not.toHaveProperty('by');
});
