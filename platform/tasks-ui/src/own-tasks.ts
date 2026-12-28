import type { ExternalListPolisesUcDef } from '@polis/domain/polis/contract';
import type { OutputOf } from 'dmg-core';
import type { TaskSummary } from './words/task-words';

/**
 * Свои задачи приложения: которые открыло оно само, в любом полисе, и
 * поручения людей там, где оно хозяин. Полис без хозяина — ничей.
 */
export class OwnTasks {
  private readonly polises: ReadonlySet<string>;

  constructor(
    private readonly app: string,
    polises: OutputOf<typeof ExternalListPolisesUcDef>,
  ) {
    this.polises = new Set(
      polises
        .filter(({ ownerApp }) => ownerApp === app)
        .map(({ polisId }) => polisId),
    );
  }

  has({ app, polis }: Pick<TaskSummary, 'app' | 'polis'>): boolean {
    return app === undefined
      ? this.polises.has(polis.polisId)
      : app.name === this.app;
  }
}
