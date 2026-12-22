import { DomainRuleDef, ok, type ReadonlyAr, RulesDef } from 'dmg-core';
import type { People } from '../../users/contract';
import type { PolisAr } from './polis.ar';
import { PolisErrors } from './polis.errors';

/** Имя, которое хотят взять, и остальные компании. */
export type PolisNameCtx = {
  readonly name: string;
  readonly others: readonly ReadonlyAr<PolisAr>[];
};

const nameFree = DomainRuleDef.define({
  name: 'nameFree',
  label: 'Имя свободно',
  description:
    'Имени нет и не было ни у одной другой компании; регистр и лишние пробелы не в счёт.',
  error: PolisErrors.NAME_TAKEN,
  check: ({ name, others }: PolisNameCtx) =>
    others.some((polis) => polis.hasHeldName(name))
      ? PolisErrors.NAME_TAKEN.err({ name })
      : ok(),
});

/** Ответ справочника о тех, кого касается действие. */
export type PeopleKnownCtx = Pick<People, 'unknown'>;

const personKnown = DomainRuleDef.define({
  name: 'personKnown',
  label: 'Человек есть в справочнике',
  description: 'Действие касается только тех, кого справочник людей знает.',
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
    'Допустимость действий при нынешних компаниях и ответе справочника людей.',
  rules: { nameFree, personKnown },
});
