import { describe, expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import { UserAr } from './user.ar';

// Список людей пока правят руками: ошибка в файле — отказ, а не тихий пропуск.

const row = {
  uuid: testUuid('vera'),
  name: 'Вера',
  createdAt: 0,
  updatedAt: 0,
  version: 0,
};

describe('UserAr.restore', () => {
  it('лишнее поле и имя в две строки — исключение', () => {
    const extra = { ...row, nmae: 'Вера' };

    expect(() => UserAr.restore(extra)).toThrow();
    expect(() => UserAr.restore({ ...row, name: 'Вера\nРенат' })).toThrow();
  });
});
