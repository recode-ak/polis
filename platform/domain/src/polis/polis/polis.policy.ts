import type { ObjectRecord } from '@polis/kernel';
import { PolicyDef, type ReadonlyAr, Rule } from 'dmg-core';
import type { PolisAr } from './polis.ar';

/** Контекст прав: полис, над которым действие. */
export type PolisCtx = { readonly polis: ReadonlyAr<PolisAr> };

/** Контекст права войти: родитель полиса, в который входят. */
export type PolisParentCtx = { readonly parent: ReadonlyAr<PolisAr> };

/** Контекст права исправить: чья запись. */
export type PolisRecordCtx = { readonly record: Pick<ObjectRecord, 'by'> };

export const PolisPolicy = PolicyDef.define({
  name: 'polis',
  label: 'Права в полисе',
  description:
    'Кто ведёт полис — его организаторы, руководитель среди них всегда; кто может выйти — сам член; кто может исправить основание — автор записи; кто может войти сверху — организатор полиса уровнем выше. В участники вступают и уходят только за себя.',
  rules: {
    canOrganize: Rule.of({
      name: 'canOrganize',
      label: 'Организатор полиса',
      denyMessage: 'Это может только организатор этого полиса.',
      check: (subject: { readonly uuid: string }, { polis }: PolisCtx) =>
        polis.isOrganizedBy(subject.uuid),
    }),
    /** Прямой родитель, а не любой выше: через уровень входят по одному. */
    canEnter: Rule.of({
      name: 'canEnter',
      label: 'Организатор родителя',
      denyMessage:
        'Войти может только организатор полиса уровнем выше. Организуешь полис ещё выше — сначала войди в тот, что между ними.',
      check: (subject: { readonly uuid: string }, { parent }: PolisParentCtx) =>
        parent.isOrganizedBy(subject.uuid),
    }),
    /** Руководитель — тоже член: выйти ему не даёт агрегат. */
    canLeave: Rule.of({
      name: 'canLeave',
      label: 'Член полиса',
      denyMessage: 'Не член полиса.',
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
