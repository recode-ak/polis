import type { ReadonlyAr } from 'dmg-core';
import type { PolisAr } from './polis.ar';
import type { PolisInside } from './polis.ar.types';

/** Кто внутри полиса — по всем полисам сразу: сам он знает только родителя. */
export class PolisBranch {
  constructor(private readonly all: readonly ReadonlyAr<PolisAr>[]) {}

  /**
   * Полисы внутри, родитель раньше своих, соседи — по дню заведения. Через
   * вложенную компанию идёт, только если спросили (`nested`): её люди — не
   * люди той, внутри которой она стоит.
   */
  inside(parentId: string, nested: boolean): PolisInside[] {
    return this.all
      .filter((polis) => polis.parentId === parentId)
      .map((polis) => polis.details())
      .toSorted((a, b) => a.since - b.since)
      .flatMap(({ polisId, name, kind, leaderId, members, ...now }) => {
        const { ownerApp, closed } = now;
        const head = { polisId, name, kind, parentId, ownerApp, closed };
        if (kind === 'company' && !nested) return [head];
        return [
          { ...head, leaderId, members },
          ...this.inside(polisId, nested),
        ];
      });
  }
}
