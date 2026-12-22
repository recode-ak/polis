import { TextFields } from '@polis/kernel';
import { BaseEntityFields } from 'dmg-core';
import * as v from 'valibot';

/**
 * Entity человека — единственное место структуры состояния. Схема строгая:
 * файл пока правят руками, и опечатка в поле — отказ, а не тихий пропуск.
 */
export const UserState = v.strictObject({
  ...BaseEntityFields,
  name: TextFields.line('Имя человека'),
});

export type UserState = v.InferOutput<typeof UserState>;
