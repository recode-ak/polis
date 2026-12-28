type Place = {
  readonly polis: { readonly name: string };
  readonly goal?: { readonly name: string } | undefined;
};

/** Где: «Бюро · цель «Ремонт»». */
export const placeWords = ({ polis, goal }: Place): string =>
  goal === undefined ? polis.name : `${polis.name} · цель «${goal.name}»`;
