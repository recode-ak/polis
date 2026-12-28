import type {
  ExternalGetPolisUcDef,
  ExternalListPersonParticipationsUcDef,
  ExternalListPolisesUcDef,
} from '@polis/domain/polis/contract';
import type { ExternalListProjectsUcDef } from '@polis/domain/projects/contract';
import type { OutputOf } from 'dmg-core';
import { TaskPlaces } from '../task-places';

type Listed = OutputOf<typeof ExternalListPolisesUcDef>[number];
type Named = Pick<Listed, 'polisId' | 'name' | 'closed' | 'ownerApp'>;
type Polis = OutputOf<typeof ExternalGetPolisUcDef>;
type Joined = OutputOf<typeof ExternalListPersonParticipationsUcDef>;
type Goal = OutputOf<typeof ExternalListProjectsUcDef>[number];

/** Где этот человек может записать сделанное. */
export class ReportPlaces {
  readonly tasks: TaskPlaces;

  constructor(
    private readonly own: { readonly app: string; readonly personId: string },
  ) {
    this.tasks = new TaskPlaces(own);
  }

  /**
   * Открытые полисы приложения, где человек член или нынешний участник:
   * поручать участнику нельзя, а записать своё — можно.
   */
  where(
    listed: readonly Named[],
    polises: readonly Polis[],
    joined: Joined,
  ): { polisId: string; name: string }[] {
    const mine = new Set([
      ...this.tasks.where(polises).map(({ polisId }) => polisId),
      ...joined
        .filter(({ periods }) => periods.at(-1)?.gone === undefined)
        .map(({ polis }) => polis.polisId),
    ]);
    return listed
      .filter(
        ({ polisId, closed, ownerApp }) =>
          mine.has(polisId) &&
          closed === undefined &&
          ownerApp === this.own.app,
      )
      .map(({ polisId, name }) => ({ polisId, name }));
  }

  /** К какой цели; у проекта свой полис — запись там, к нему самому. */
  goals(projects: readonly Goal[]): { placeId: string; name: string }[] {
    return projects
      .filter(
        ({ closed, ownPolisId }) =>
          closed === undefined && ownPolisId === undefined,
      )
      .map(({ projectId, name }) => ({ placeId: projectId, name }));
  }
}
