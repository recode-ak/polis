import { DomainRuleDef, ok, type ReadonlyAr, RulesDef } from 'dmg-core';
import type { PolisAr } from './polis.ar';
import type { PolisPlace } from './polis.ar.types';
import { PolisErrors } from './polis.errors';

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
    'Проект и отдел стоят внутри любого полиса, компания — только внутри компании.',
  error: PolisErrors.PLACE_FORBIDDEN,
  check: ({ kind, polis }: PolisPlaceCtx) =>
    kind === 'company' && polis.kind !== 'company'
      ? PolisErrors.PLACE_FORBIDDEN.err()
      : ok(),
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

export const PolisRules = RulesDef.define({
  name: 'polis',
  label: 'Правила компаний',
  description:
    'Допустимость действий при нынешних компаниях и ответе сервиса людей.',
  rules: { nameFree, placeAllowed, personKnown },
});
