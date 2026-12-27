import type { Happened } from '@polis/kernel';
import { ok, type Result, type Timestamp } from 'dmg-core';
import type { PolisAr } from './polis.ar';
import type { MovedPerson } from './polis.ar.types';

/** Полис закрывается вслед за проектом, его люди — в родителе. */
export class PolisClosing {
  constructor(
    private readonly polis: PolisAr,
    private readonly parent: PolisAr,
  ) {}

  /**
   * Кто перешёл. Уже закрыт — никто: повтор закрытия ничего не меняет. Родителя
   * о закрытости не спрашивают: отказ запер бы дело, а людям некуда. День
   * события — у закрытия: в родителе люди с дня записи.
   */
  run(
    basis: string,
    by: string,
    at: Timestamp,
    happened?: Happened,
  ): Result<{ moved: readonly MovedPerson[] }, never> {
    if (this.polis.isClosed) return ok({ moved: [] });
    const { polisId, name, members } = this.polis.details();
    const from = { polisId, name };
    const taken = this.parent.take({ people: members, from, basis }, by, at);
    if (!taken.ok) return taken;
    const closed = this.polis.close(basis, by, at, happened);
    return closed.ok ? ok({ moved: taken.value }) : closed;
  }
}
