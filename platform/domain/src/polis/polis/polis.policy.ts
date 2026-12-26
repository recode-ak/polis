import type { ObjectRecord } from '@polis/kernel';
import { PolicyDef, type ReadonlyAr, Rule } from 'dmg-core';
import type { PolisAr } from './polis.ar';

/** Контекст прав: компания, над которой действие. */
export type PolisCtx = { readonly polis: ReadonlyAr<PolisAr> };

/** Контекст права исправить: чья запись. */
export type PolisRecordCtx = { readonly record: Pick<ObjectRecord, 'by'> };

export const PolisPolicy = PolicyDef.define({
  name: 'polis',
  label: 'Права в компании',
  description:
    'Кто ведёт компанию — её организаторы, руководитель среди них всегда; кто может выйти — сам член; кто может исправить основание — автор записи. В участники вступают и уходят только за себя.',
  rules: {
    canOrganize: Rule.of({
      name: 'canOrganize',
      label: 'Организатор компании',
      denyMessage: 'Это может только организатор этой компании.',
      check: (subject: { readonly uuid: string }, { polis }: PolisCtx) =>
        polis.isOrganizedBy(subject.uuid),
    }),
    /** Руководитель — тоже член: выйти ему не даёт агрегат. */
    canLeave: Rule.of({
      name: 'canLeave',
      label: 'Член компании',
      denyMessage: 'Не член компании.',
      check: (subject: { readonly uuid: string }, { polis }: PolisCtx) =>
        polis.hasMember(subject.uuid),
    }),
    /** Что действие уместно, решает агрегат: повтор должен услышать «уже так». */
    isPerson: Rule.of<{ readonly uuid: string }>({
      name: 'isPerson',
      label: 'Любой человек, за себя',
      denyMessage: 'Это человек делает сам за себя.',
      check: () => true,
    }),
    /** Членства не требует: причину выхода исправляет вышедший. */
    canCorrect: Rule.of({
      name: 'canCorrect',
      label: 'Автор записи',
      denyMessage: 'Исправить можно только своё основание.',
      check: (subject: { readonly uuid: string }, { record }: PolisRecordCtx) =>
        record.by === subject.uuid,
    }),
  },
});
