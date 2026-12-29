import type { placesOf } from '../../../../../backend/reports/src/day-summary/day-places';

// Своё дерево мест: доменное наружу модуля не выходит (ARC-04), а судье нужно
// только прочесть, что над чем стоит.

export type Place = ReturnType<typeof placesOf>[number];
type PlaceRef = Pick<Place, 'polisId' | 'goalId'>;

export const placeIdOf = ({ polisId, goalId }: PlaceRef): string =>
  goalId ?? polisId;

export class PlaceTree {
  constructor(readonly places: readonly Place[]) {}

  nameOf(ref: PlaceRef): string | undefined {
    return this.find(placeIdOf(ref))?.name;
  }

  /** Ближнее первым. */
  above({ parentId }: Place): Place[] {
    const parent = this.find(parentId);
    return parent ? [parent, ...this.above(parent)] : [];
  }

  /** Само место и всё под ним. */
  within(place: Place): Place[] {
    const id = placeIdOf(place);
    const inside = this.places.filter(({ parentId }) => parentId === id);
    return [place, ...inside.flatMap((one) => this.within(one))];
  }

  private find(id: string | undefined): Place | undefined {
    return this.places.find((place) => placeIdOf(place) === id);
  }
}
