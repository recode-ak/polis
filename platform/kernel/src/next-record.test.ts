import { expect, it } from 'bun:test';
import { authorFields, nextRecord } from './next-record';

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

it('записал агент по поручению — рядом с человеком стоит agent', () => {
  const by = { by: 'вера', agent: true } as const;

  expect(nextRecord({ lastRecord: 0 }, by, 10)).toEqual({
    ...{ no: 1, at: 10, by: 'вера', agent: true },
  });
  // В состояние объекта отметка не идёт: прежний тег её там не прочтёт.
  expect(authorFields(by)).toEqual({ by: 'вера' });
});
