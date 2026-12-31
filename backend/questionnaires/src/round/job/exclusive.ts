import type { DomainError, Result } from 'dmg-core';

/**
 * Исполняет дело, пока данные больше никто не меняет, и отпускает их так, чтобы
 * ждущая команда человека успела вперёд. Не дождалось — отказ, дело не звано.
 * Замок даёт сборка: модуль о каталоге данных не знает (D-PL-45).
 */
export type Exclusive = <T, E extends DomainError>(
  work: () => Promise<Result<T, E>>,
) => Promise<Result<T, E | DomainError>>;

/** Данные в памяти, делить их не с кем. */
export const unlocked: Exclusive = (work) => work();
