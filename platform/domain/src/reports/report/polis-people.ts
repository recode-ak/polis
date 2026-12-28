import type { OutputOf } from 'dmg-core';
import type { GetParticipantsUcDef, GetPolisUcDef } from '../../polis/contract';

type Members = Pick<OutputOf<typeof GetPolisUcDef>, 'members'>['members'];
type Participants = OutputOf<typeof GetParticipantsUcDef>['participants'];

/** Кто сейчас в полисе, по ответам «Полиса»: член или нынешний участник. */
export class PolisPeople {
  constructor(
    private readonly members: Members,
    private readonly participants: Participants,
  ) {}

  /** Участник ушёл, когда у его последнего периода есть конец. */
  includes(personId: string): boolean {
    return (
      this.members.some(({ person }) => person.personId === personId) ||
      this.participants.some(({ person, periods }) => {
        const last = periods.at(-1);
        return (
          person.personId === personId &&
          last !== undefined &&
          last.gone === undefined
        );
      })
    );
  }
}
