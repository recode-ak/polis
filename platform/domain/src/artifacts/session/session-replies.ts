import type { Timestamp } from 'dmg-core';
import type { SessionState, TurnVo } from './session.state';
import { type PlacedTurn, QUIET_MS, turnKey } from './session-part';

/**
 * Ход с единственной репликой человека в сессии. Вторую доказывает другой
 * ход, `nextReplyAt` или отметка о реплике вне ходов.
 */
export function onlyReply({
  turns,
  repliedElsewhere,
}: Pick<SessionState, 'turns' | 'repliedElsewhere'>): TurnVo | undefined {
  const [first, second] = turns.filter(({ reply }) => reply);
  if (!first || second || repliedElsewhere) return undefined;
  const hasNext = turns.some(
    ({ nextReplyAt }) =>
      nextReplyAt !== undefined && nextReplyAt !== first.startedAt,
  );
  return hasNext ? undefined : first;
}

/**
 * Кладёт в черновик взятые ходы части. `finished` — все её законченные ходы:
 * от невзятого остаётся только то, что человек там говорил. Время прежних
 * ходов от этого меняется — их куски «Труд» заберёт ещё раз.
 */
export function takeTurns(
  draft: SessionState,
  finished: readonly PlacedTurn[],
  taken: readonly TurnVo[],
): void {
  const only = onlyReply(draft);
  const replies = finished.filter(({ turn }) => turn.reply);
  const ended = endReply(draft.turns, replies[0]?.turn.startedAt);
  if (replies.length > taken.filter(({ reply }) => reply).length) {
    draft.repliedElsewhere = true;
  }
  draft.turns.push(...taken);
  const counted = only && !onlyReply(draft) ? [only] : [];
  const retimed = new Set(
    [...ended, ...counted].map((turn) => turnKey(draft.agent, turn)),
  );
  for (const chunk of draft.chunks) {
    if (chunk.turns.some((key) => retimed.has(key))) delete chunk.recordedAt;
  }
}

/**
 * Следующая реплика ходу, который закрыла тишина: часть с ней пришла позже,
 * а сказана она раньше, чем кончился час прежней, — те же 15 минут.
 */
function endReply(
  turns: readonly TurnVo[],
  next: Timestamp | undefined,
): readonly TurnVo[] {
  if (next === undefined) return [];
  const ended = turns.filter(
    ({ reply, nextReplyAt, startedAt }) =>
      reply &&
      nextReplyAt === undefined &&
      startedAt <= next &&
      next - startedAt < QUIET_MS,
  );
  for (const turn of ended) turn.nextReplyAt = next;
  return ended;
}
