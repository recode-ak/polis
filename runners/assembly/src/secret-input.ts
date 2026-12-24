import { type AnyUseCaseDef, SchemaMark } from 'dmg-core';
import * as v from 'valibot';

const SECRET = new SchemaMark('secret');

/**
 * Вход операции, у которой есть `F.secret`, — таким, каким его можно писать в
 * журнал. Метка прячет значение своего поля, а незнакомое поле и негодное
 * значение открытого платформа пишет как пришли: опечатка в имени поля
 * положила бы в журнал всю сессию. Такое значение заменяется, поэтому отказ
 * схемы остаётся отказом и называет поле.
 */
export function loggableInput(def: AnyUseCaseDef, input: unknown): unknown {
  if (!SECRET.contains(def.input)) return input;
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return 'скрыто';
  }
  return Object.fromEntries(
    Object.entries(input).map(([name, value]) => {
      const field = SECRET.field(def.input, name);
      const loggable =
        field !== undefined && (SECRET.marked(field) || v.is(field, value));
      // Объект: ни текст, ни число им не окажется, и схема его не примет.
      return [name, loggable ? value : { скрыто: true }];
    }),
  );
}
