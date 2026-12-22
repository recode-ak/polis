import { PolicyDef, type ReadonlyAr, Rule } from 'dmg-core';
import type { PolisAr } from './polis.ar';

/** Контекст прав: компания, над которой действие. */
export type PolisCtx = { readonly polis: ReadonlyAr<PolisAr> };

export const PolisPolicy = PolicyDef.define({
  name: 'polis',
  label: 'Права в компании',
  description:
    'Кто может вести записи компании — её руководитель; кто может выйти — сам член.',
  rules: {
    canLead: Rule.of({
      name: 'canLead',
      label: 'Руководитель компании',
      denyMessage: 'Это может только руководитель.',
      check: (subject: { readonly uuid: string }, { polis }: PolisCtx) =>
        polis.isLedBy(subject.uuid),
    }),
    /** Руководитель — тоже член: выйти ему не даёт агрегат. */
    canLeave: Rule.of({
      name: 'canLeave',
      label: 'Член компании',
      denyMessage: 'Не член компании.',
      check: (subject: { readonly uuid: string }, { polis }: PolisCtx) =>
        polis.hasMember(subject.uuid),
    }),
  },
});
