import type { ExternalListPolisesUcDef } from '@polis/domain/polis/contract';
import type { ExternalListPersonReportsUcDef } from '@polis/domain/reports/contract';
import type { OutputOf } from 'dmg-core';
import { OwnTasks } from '../own-tasks';

type Entry = OutputOf<typeof ExternalListPersonReportsUcDef>['entries'][number];

/**
 * Что человек написал сам в полисах приложения. Поручения, работа с агентом и
 * записанное о нём кем-то другим — не его слова: здесь их не правят.
 */
export const ownReports = (
  entries: readonly Entry[],
  polises: OutputOf<typeof ExternalListPolisesUcDef>,
  { app, personId }: { readonly app: string; readonly personId: string },
): Entry[] => {
  const own = new OwnTasks(app, polises);
  return entries.filter(
    ({ kind, by, polis }) =>
      kind === 'report' && by?.personId === personId && own.has({ polis }),
  );
};
