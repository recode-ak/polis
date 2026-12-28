import { type OutputOf, PolicyDef, Rule } from 'dmg-core';
import type { GetPolisUcDef } from '../../polis/contract';

/** Контекст права: полис, у которого называют час, — по ответу «Полиса». */
export type SummaryTimeCtx = {
  readonly polis: Pick<OutputOf<typeof GetPolisUcDef>, 'members'>;
};

export const CompanyDayPolicy = PolicyDef.define({
  name: 'companyDay',
  label: 'Права на час итога',
  description:
    'Час итога дня называет организатор компании, руководитель среди них всегда.',
  rules: {
    canSetTime: Rule.of({
      name: 'canSetTime',
      label: 'Организатор компании',
      denyMessage: 'Назвать час итога дня может только организатор компании.',
      check: ({ uuid }: { readonly uuid: string }, { polis }: SummaryTimeCtx) =>
        polis.members.some(
          ({ person, organizerSince }) =>
            person.personId === uuid && organizerSince !== undefined,
        ),
    }),
  },
});
