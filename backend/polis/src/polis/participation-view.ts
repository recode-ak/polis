import type { PolisParticipant } from '@polis/domain/polis';
import type { PeopleNames } from '@polis/kernel';

/** Кого, кроме самого участника, назовёт его участие: автор итога. */
export const signersOf = ({ outcome }: PolisParticipant): readonly string[] =>
  outcome?.by === undefined ? [] : [outcome.by];

/** Периоды и итог — одни и те же в ответе о полисе и о человеке. */
export const participationView = (
  { periods, outcome }: PolisParticipant,
  names: PeopleNames,
) => ({
  periods: [...periods],
  ...(outcome && {
    outcome: {
      ...outcome,
      by: outcome.by === undefined ? undefined : names.person(outcome.by),
    },
  }),
});
