import { type OutputOf, PolicyDef, Rule } from 'dmg-core';
import type { GetPolisUcDef } from '../../polis/contract';

/** Контекст права: полис, который управляет помечаемым, — по ответу «Полиса». */
export type MarkCtx = {
  readonly polis: Pick<OutputOf<typeof GetPolisUcDef>, 'members'>;
};

export const ReportingMarkPolicy = PolicyDef.define({
  name: 'reportingMark',
  label: 'Права на метку отчётности',
  description:
    'Метку ставит и снимает организатор полиса, который управляет делом, или само приложение-хозяин этого полиса, без человека.',
  rules: {
    /** Приложение без человека сверяет сама операция: субъекта у него нет. */
    canMark: Rule.of({
      name: 'canMark',
      label: 'Организатор управляющего полиса',
      denyMessage:
        'Поставить и снять метку может организатор полиса, который управляет делом, или приложение-хозяин этого полиса.',
      check: ({ uuid }: { readonly uuid: string }, { polis }: MarkCtx) =>
        polis.members.some(
          ({ person, organizerSince }) =>
            person.personId === uuid && organizerSince !== undefined,
        ),
    }),
  },
});
