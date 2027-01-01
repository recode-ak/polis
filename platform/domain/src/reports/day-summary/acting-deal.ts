/** Дело со своим полисом. */
type OwnDeal = {
  readonly closed?: unknown;
  readonly since?: { readonly at: number } | undefined;
};

/**
 * Каким делом живёт полис: прежнее закрыла смена вида, а потом завели новое.
 * Не закрытое, нет его — последнее по заведению: порядок в ответе «Проектов»
 * этого не говорит, его меняет любая правка.
 */
export const actingDeal = <D extends OwnDeal>(
  deals: readonly D[],
): D | undefined =>
  deals
    .toSorted(
      (a, b) =>
        Number(!a.closed) - Number(!b.closed) ||
        (a.since?.at ?? 0) - (b.since?.at ?? 0),
    )
    .at(-1);
