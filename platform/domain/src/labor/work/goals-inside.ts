type Placed = { readonly projectId: string; readonly goalId?: string };

/** Цели внутри этой на любой глубине, без неё самой; `deals` — дела её полиса. */
export function goalsInside(
  projectId: string,
  deals: readonly Placed[],
): readonly string[] {
  return deals
    .filter(({ goalId }) => goalId === projectId)
    .flatMap((goal) => [goal.projectId, ...goalsInside(goal.projectId, deals)]);
}
