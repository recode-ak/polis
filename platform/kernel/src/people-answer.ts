import { CoreErrors, type DomainError, ok, type Result } from 'dmg-core';
import { type KnownPerson, PeopleNames } from './people-names';

/** Ответ `getUsersByIds`; тип свой: договор сервиса kernel не видит (ARC-02). */
type Answer<E extends DomainError> = Result<
  {
    readonly users: readonly KnownPerson[];
    /** О ком сервис не ответил, а в копии их нет. */
    readonly unavailable: readonly string[];
  },
  E
>;

/** Имена для чтения: сервис молчит — без имён, компания важнее подписи. */
function names<E extends DomainError>(res: Answer<E>) {
  if (res.ok) return ok({ names: new PeopleNames(res.value.users) });
  if (res.error.code !== CoreErrors.SERVICE_UNAVAILABLE.code) return res;
  return ok({ names: new PeopleNames([]) });
}

/**
 * Кого из спрошенных сервис не знает — для действия. О ком он не ответил, тот
 * не неизвестный: действие отказывает, а не гадает.
 */
function unknown<E extends DomainError>(
  asked: readonly string[],
  res: Answer<E>,
) {
  if (!res.ok) return res;
  const { users, unavailable } = res.value;
  if (unavailable.length > 0) {
    return CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'user' });
  }
  const known = new Set(users.map(({ uuid }) => uuid));
  return ok({ unknown: asked.filter((uuid) => !known.has(uuid)) });
}

/** Единственное место, где разобран ответ сервиса людей. */
export const PeopleAnswer = { names, unknown };
