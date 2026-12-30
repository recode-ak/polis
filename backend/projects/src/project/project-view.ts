import {
  type GoalTree,
  NO_PROGRESS,
  type ProjectAr,
} from '@polis/domain/projects';
import type { PeopleNames } from '@polis/kernel';
import type { ProjectManagers } from './project-manager';

type Row = ReturnType<ProjectAr['summary']>;

/** Кого список дел называет по имени. */
export const peopleOf = (rows: readonly Row[]): string[] =>
  rows
    .flatMap(({ managerId, acceptorId, closed }) => [
      managerId,
      acceptorId,
      closed?.by,
    ])
    .filter((id) => id !== undefined);

/** По дню заведения: в хранилище записанное уходит в конец. */
export const byAge = (
  a: Pick<ProjectAr, 'createdAt'>,
  b: Pick<ProjectAr, 'createdAt'>,
): number => a.createdAt - b.createdAt;

/** Сдача, возврат, приёмка: автор — по имени; `agent` — записал агент по его поручению. */
export const signed = <T extends { readonly by: string }>(
  record: T | undefined,
  names: PeopleNames,
  agent = false,
) =>
  record && {
    ...record,
    by: names.person(record.by),
    ...(agent && { agent: true as const }),
  };

/** Чем кончилось дело; закрыло приложение — человека нет. */
export const shownClosing = (closed: Row['closed'], names: PeopleNames) =>
  closed && {
    ...closed,
    by: closed.by === undefined ? undefined : names.person(closed.by),
  };

/** Дела для списка. В хранилище записанное уходит в конец: порядок — по заведению. */
export const listedProjects = (
  rows: readonly Row[],
  managers: ProjectManagers,
  names: PeopleNames,
  tree: GoalTree,
) =>
  rows
    .toSorted((a, b) => a.since - b.since)
    .map(({ since: _, managerId, acceptorId, closed, ...summary }) => ({
      ...summary,
      ...NO_PROGRESS,
      ...managers.of({ managerId, ownPolisId: summary.ownPolisId }),
      acceptor: acceptorId ? names.person(acceptorId) : undefined,
      closed: shownClosing(closed, names),
      goals: tree.count(summary.projectId),
    }));
