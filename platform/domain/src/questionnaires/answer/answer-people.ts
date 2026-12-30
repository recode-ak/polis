import type { Whom } from '../round/round.state';
import type { Told } from './answer.state';
import type { Questions } from './answer-course';
import { isAnswer } from './said';

/** Сказал хоть что-то: пропуски не в счёт. */
export const isAnswered = ({ said }: Pick<Told, 'said'>): boolean =>
  said.some((at) => isAnswer(at.said));

/**
 * О ком спросили этим листом и о ком что-то сказали. Где отвечающий отмечает
 * сам: решил — спросили об отмеченных, не решил — обо всех в списке, и он
 * промолчал. Человек в двух частях — один раз, с меткой той, где о нём сказали.
 */
export function whomOf(
  { sheet, people: listed = {} }: Questions,
  { said, picked }: Told,
): { readonly people: Whom[]; readonly self: boolean } {
  const isTold = (part: string, personId?: string) =>
    said.some(
      (at) => at.part === part && at.personId === personId && isAnswer(at.said),
    );
  const people = new Map<string, Whom>();
  for (const { code, pick, canAdd } of sheet.parts) {
    // У части не о людях списка не бывает: его отвергнет вход круга.
    const list = listed[code] ?? [];
    const marked = pick ? picked[code] : undefined;
    for (const personId of marked ?? list.map((each) => each.personId)) {
      const as =
        list.find((each) => each.personId === personId)?.as ?? canAdd?.as;
      const answered = isTold(code, personId);
      const known = people.get(personId);
      if (as && (!known || (answered && !known.answered))) {
        people.set(personId, { personId, as, answered });
      }
    }
  }
  const self = sheet.parts.some(
    ({ code, about }) => about === 'self' && isTold(code),
  );
  return { people: [...people.values()], self };
}
