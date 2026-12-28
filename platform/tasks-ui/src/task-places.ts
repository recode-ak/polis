import type {
  ExternalGetParticipantsUcDef,
  ExternalGetPolisUcDef,
  ExternalListPolisesUcDef,
} from '@polis/domain/polis/contract';
import type { OutputOf } from 'dmg-core';

type Listed = OutputOf<typeof ExternalListPolisesUcDef>;
type Polis = OutputOf<typeof ExternalGetPolisUcDef>;
type Participants = OutputOf<typeof ExternalGetParticipantsUcDef>;
type Place = Pick<
  Polis['inside'][number],
  'polisId' | 'name' | 'members' | 'closed' | 'ownerApp'
>;

/** Куда этот человек может поставить задачу и кому там её поручить. */
export class TaskPlaces {
  constructor(
    private readonly own: { readonly app: string; readonly personId: string },
  ) {}

  /**
   * Какие полисы прочитать, `getPolis` с `nested: true`: операции «мои полисы»
   * нет, а ответ полиса, что не стоит в другом, несёт всё, что внутри.
   */
  toRead(polises: Listed): string[] {
    return polises
      .filter(({ parentId }) => parentId === undefined)
      .map(({ polisId }) => polisId);
  }

  /** Куда: человек там член, полис открыт, а хозяин — приложение. */
  where(polises: readonly Polis[]): { polisId: string; name: string }[] {
    return polises
      .flatMap((polis): Place[] => [polis, ...polis.inside])
      .filter((place) => this.fits(place))
      .map(({ polisId, name }) => ({ polisId, name }));
  }

  /**
   * Кому: члены и нынешние участники, по имени, сам человек — «Ты». Полис
   * чужой или ничей — `undefined`: поставленное там приложение не покажет, а
   * у чужого polis и откажет. Состоит ли человек в полисе и открыт ли тот,
   * здесь не проверено: это `where`, а отказ даст `createTask`.
   */
  people(
    { ownerApp, members }: Polis,
    { participants }: Participants,
  ): { personId: string; name: string }[] | undefined {
    if (ownerApp !== this.own.app) return undefined;
    const here = [
      ...members,
      ...participants.filter(
        ({ periods }) => periods.at(-1)?.gone === undefined,
      ),
    ];
    return here
      .map(({ person: { personId, name = 'Имя неизвестно' } }) => ({
        personId,
        name: personId === this.own.personId ? 'Ты' : name,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }

  private fits({ members = [], closed, ownerApp }: Place): boolean {
    return (
      closed === undefined &&
      ownerApp === this.own.app &&
      members.some(({ person }) => person.personId === this.own.personId)
    );
  }
}
