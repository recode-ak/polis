import {
  AnswerErrors,
  type AskedSheet,
  type RoundAr,
  RoundErrors,
} from '@polis/domain/questionnaires';
import {
  type Caller,
  CoreErrors,
  type Identified,
  ok,
  type Trace,
} from 'dmg-core';
import type { RoundRepo } from './round.repo';

export type RoundAccess = { readonly round: RoundAr };
/** Строка спрошенного: круг, она сама и её лист. */
export type AskedAccess = AskedSheet & RoundAccess;

export async function askedAccess(repo: RoundRepo, askedId: string) {
  const round = await repo.findByAsked(askedId);
  const found = round?.askedAt(askedId);
  return round && found
    ? ok({ round, ...found })
    : AnswerErrors.NOT_ASKED.err();
}

/** Чужая строка — всё равно что никакой: кого спросили, до конца не видно. */
export const checkAsked = (
  { asked }: AskedAccess,
  caller: Caller<Identified>,
) =>
  caller.subject()?.uuid === asked.personId
    ? ok()
    : AnswerErrors.NOT_ASKED.err();

/** Команды круга — из его приложения: из другого не нашлась бы задача. */
export const checkRoundApp = ({ round }: RoundAccess, trace: Trace) =>
  trace.channel?.name === round.app
    ? ok()
    : CoreErrors.ACCESS_DENIED.err({
        rule: 'roundApp',
        denyMessage:
          'Отвечают и закрывают круг из того приложения, которое его открыло: сделай это из него, с его подписью.',
      });

/** Круг по id для команды: есть ли он и из его ли приложения просят. */
export async function roundAccess(
  repo: RoundRepo,
  roundId: string,
  trace: Trace,
) {
  const round = await repo.findById(roundId);
  if (!round) return RoundErrors.NOT_FOUND.err({ roundId });
  const fromHere = checkRoundApp({ round }, trace);
  return fromHere.ok ? ok({ round }) : fromHere;
}
