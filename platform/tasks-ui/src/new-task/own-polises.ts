import {
  ExternalGetPolisUcDef,
  ExternalListPolisesUcDef,
} from '@polis/domain/polis/contract';
import { type DomainError, type OutputOf, ok, type Result } from 'dmg-core';
import type { ReadPort } from 'dmg-ui';
import type { NewTaskScreenDef } from './new-task.screen';

type Read = ReadPort<typeof NewTaskScreenDef>;
type Whole = OutputOf<typeof ExternalGetPolisUcDef>;
type Place = Pick<
  Whole['inside'][number],
  'polisId' | 'name' | 'members' | 'closed' | 'ownerApp'
>;

/** Куда человек может поставить задачу: он член, полис открыт, а хозяин — приложение. */
export class OwnPolises {
  constructor(
    private readonly read: Read,
    private readonly app: string,
  ) {}

  /**
   * Операции «мои полисы» нет: людей спрашиваем у каждой компании, что не
   * стоит в другой, — её ответ несёт всё, что внутри, и вложенные компании.
   */
  async of(
    personId: string,
  ): Promise<Result<{ polisId: string; name: string }[], DomainError>> {
    const listed = await this.read(ExternalListPolisesUcDef, {});
    if (!listed.ok) return listed;
    const roots = listed.value.filter(({ parentId }) => parentId === undefined);
    const answers = await Promise.all(
      roots.map(({ polisId }) =>
        this.read(ExternalGetPolisUcDef, { polisId, nested: true }),
      ),
    );
    const places: Place[] = [];
    for (const answer of answers) {
      if (!answer.ok) return answer;
      places.push(answer.value, ...answer.value.inside);
    }
    return ok(
      places
        .filter((place) => this.fits(place, personId))
        .map(({ polisId, name }) => ({ polisId, name })),
    );
  }

  private fits(
    { members = [], closed, ownerApp }: Place,
    personId: string,
  ): boolean {
    return (
      closed === undefined &&
      ownerApp === this.app &&
      members.some(({ person }) => person.personId === personId)
    );
  }
}
