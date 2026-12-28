import { type Happened, isLedFrom } from '@polis/kernel';
import { DomainRuleDef, ok, type ReadonlyAr, RulesDef } from 'dmg-core';
import type { PolisAr } from './polis.ar';
import type { PolisPlace } from './polis.ar.types';
import { PolisErrors } from './polis.errors';

/** Id, который дало приложение, и все полисы. */
export type PolisIdCtx = {
  /** Нет — id даст сервер. */
  readonly id: string | undefined;
  readonly all: readonly ReadonlyAr<PolisAr>[];
  /** По id уже есть история: он может быть и у проекта, и у задачи. */
  readonly recorded: boolean;
};

const idFree = DomainRuleDef.define({
  name: 'idFree',
  label: 'Id свободен',
  description:
    'С названным id ещё нет ни полиса, ни проекта, ни задачи: история ищет по одному id.',
  error: PolisErrors.ID_TAKEN,
  check: ({ id, all, recorded }: PolisIdCtx) =>
    id !== undefined && (recorded || all.some(({ uuid }) => uuid === id))
      ? PolisErrors.ID_TAKEN.err({ polisId: id })
      : ok(),
});

/** Имя, которое хотят взять, и остальные полисы того же родителя. */
export type PolisNameCtx = {
  readonly name: string;
  readonly others: readonly ReadonlyAr<PolisAr>[];
};

const nameFree = DomainRuleDef.define({
  name: 'nameFree',
  label: 'Имя свободно',
  description:
    'Имени нет и не было ни у одного другого полиса внутри того же родителя, у компании, что стоит сама, — ни у одной такой же; регистр и лишние пробелы не в счёт.',
  error: PolisErrors.NAME_TAKEN,
  check: ({ name, others }: PolisNameCtx) =>
    others.some((polis) => polis.hasHeldName(name))
      ? PolisErrors.NAME_TAKEN.err({ name })
      : ok(),
});

/** Кого заводят и внутри кого. */
export type PolisPlaceCtx = {
  readonly kind: PolisPlace['kind'];
  readonly polis: ReadonlyAr<PolisAr>;
};

const placeAllowed = DomainRuleDef.define({
  name: 'placeAllowed',
  label: 'Место подходит виду',
  description:
    'Проект стоит внутри любого полиса, подразделение — внутри компании или подразделения, компания — только внутри компании.',
  error: PolisErrors.PLACE_FORBIDDEN,
  check: ({ kind, polis }: PolisPlaceCtx) =>
    polis.takesInside(kind) ? ok() : PolisErrors.PLACE_FORBIDDEN.err(),
});

/** Внутри кого заводят. */
export type PolisParentCtx = { readonly polis: ReadonlyAr<PolisAr> };

const parentOpen = DomainRuleDef.define({
  name: 'parentOpen',
  label: 'Полис открыт',
  description: 'Внутри закрытого полиса новый не заводят.',
  error: PolisErrors.CLOSED,
  check: ({ polis }: PolisParentCtx) =>
    polis.isClosed ? PolisErrors.CLOSED.err() : ok(),
});

/** Кого из тех, кого касается действие, сервис людей не знает. */
export type PeopleKnownCtx = { readonly unknown: string[] };

const personKnown = DomainRuleDef.define({
  name: 'personKnown',
  label: 'Человека знает сервис людей',
  description: 'Действие касается только тех, кого сервис людей знает.',
  error: PolisErrors.PERSON_UNKNOWN,
  check: ({ unknown }: PeopleKnownCtx) =>
    unknown.length > 0
      ? PolisErrors.PERSON_UNKNOWN.err({ personIds: unknown })
      : ok(),
});

/** Полис, который меняют, и откуда. */
export type SentByCtx = {
  readonly polis: ReadonlyAr<PolisAr>;
  /** Имя, которым приложение подписало запрос; нет — не назвалось. */
  readonly app: string | undefined;
};

const sentByOwner = DomainRuleDef.define({
  name: 'sentByOwner',
  label: 'Меняет приложение-хозяин',
  description:
    'Полис меняют только из приложения, которое его ведёт, и командой `polis`; хозяин не назван — из любого.',
  error: PolisErrors.OWNER_APP_OTHER,
  check: ({ polis: { ownerApp }, app }: SentByCtx) =>
    ownerApp === undefined || isLedFrom(ownerApp, app)
      ? ok()
      : PolisErrors.OWNER_APP_OTHER.err({ ownerApp }),
});

/** Полис, где называют день события; `happened` нет — не назвали. */
export type DatedCtx = {
  readonly polis: ReadonlyAr<PolisAr>;
  readonly happened?: Happened;
};

const ownerNamed = DomainRuleDef.define({
  name: 'ownerNamed',
  label: 'День события называет хозяин',
  description:
    'День события, `happened`, принимают, только когда у полиса назван хозяин.',
  error: PolisErrors.OWNER_APP_ABSENT,
  check: ({ polis, happened }: DatedCtx) =>
    happened !== undefined && polis.ownerApp === undefined
      ? PolisErrors.OWNER_APP_ABSENT.err()
      : ok(),
});

const datedByOwner = DomainRuleDef.define({
  name: 'datedByOwner',
  label: 'Опоздавший уход шлёт хозяин',
  description:
    'Уходят из любого приложения, но с днём события — только из приложения-хозяина и командой `polis`.',
  error: PolisErrors.OWNER_APP_OTHER,
  check: ({ happened, ...ctx }: SentByCtx & DatedCtx) =>
    happened === undefined ? ok() : sentByOwner.check(ctx),
});

export const PolisRules = RulesDef.define({
  name: 'polis',
  label: 'Правила полисов',
  description:
    'Допустимость действий при нынешних полисах и ответе сервиса людей.',
  rules: {
    idFree,
    sentByOwner,
    ownerNamed,
    datedByOwner,
    nameFree,
    parentOpen,
    placeAllowed,
    personKnown,
  },
});
