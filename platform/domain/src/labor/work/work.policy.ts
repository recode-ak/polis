import { PolicyDef, type ReadonlyAr, Rule } from 'dmg-core';
import type { WorkAr } from './work.ar';

/** Контекст права автора: запись, о которой речь. */
export type WorkCtx = { readonly work: ReadonlyAr<WorkAr> };

export const WorkPolicy = PolicyDef.define({
  name: 'work',
  label: 'Права на запись работы',
  description: 'Скрывает запись только тот, чья это работа.',
  rules: {
    canHide: Rule.of({
      name: 'canHide',
      label: 'Автор записи',
      denyMessage: 'Скрыть может только автор.',
      check: (subject: { readonly uuid: string }, { work }: WorkCtx) =>
        work.isBy(subject.uuid),
    }),
  },
});
