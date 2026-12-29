import { type OutputOf, PolicyDef, Rule } from 'dmg-core';
import type { GetPolisUcDef } from '../../polis/contract';

/** Контекст права: полис, у которого называют день и час, — по ответу «Полиса». */
export type WeekTimeCtx = {
  readonly polis: Pick<OutputOf<typeof GetPolisUcDef>, 'members'>;
};

export const CompanyWeekPolicy = PolicyDef.define({
  name: 'companyWeek',
  label: 'Права на расписание недели',
  description:
    'День и час отчёта за неделю называет организатор компании, руководитель среди них всегда.',
  rules: {
    canSetWeekTime: Rule.of({
      name: 'canSetWeekTime',
      label: 'Организатор компании',
      denyMessage:
        'Назвать день и час отчёта за неделю может только организатор компании.',
      check: ({ uuid }: { readonly uuid: string }, { polis }: WeekTimeCtx) =>
        polis.members.some(
          ({ person, organizerSince }) =>
            person.personId === uuid && organizerSince !== undefined,
        ),
    }),
  },
});
