import type { PolisAr } from '@polis/domain/polis';
import { type Caller, CoreErrors, type Identified, ok } from 'dmg-core';

/** Полис, который меняют, и приложение, что подписало запрос. */
export type LedPolis = {
  readonly polis: PolisAr;
  /** Имя на слово приложения; нет — не назвалось. */
  readonly app: string | undefined;
};

/** Хозяин полиса, когда действует сам: человека за вызовом нет. */
export const ownerAlone = (
  { polis, app }: LedPolis,
  caller: Caller<Identified>,
): { readonly app: string } | undefined =>
  caller.person() === undefined && app !== undefined && app === polis.ownerApp
    ? { app }
    : undefined;

/** Права без человека: хозяину можно, прочим и команде `polis` — нет. */
export const checkAlone = (led: LedPolis, caller: Caller<Identified>) =>
  ownerAlone(led, caller)
    ? ok()
    : CoreErrors.ACCESS_DENIED.err({
        rule: 'ownerAlone',
        denyMessage:
          'Без человека это может только приложение, которое ведёт полис: сделай это из него или от имени организатора.',
      });
