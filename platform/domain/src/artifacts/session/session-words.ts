import type { ChunkVo, SessionState, TurnVo } from './session.state';
import { turnKey } from './session-part';

const turnsOf = ({ agent, turns }: SessionState, chunk: ChunkVo): TurnVo[] =>
  turns.filter((turn) => chunk.turns.includes(turnKey(agent, turn)));

/** Осталось ли в куске что стирать. */
export const hasWords = (state: SessionState, chunk: ChunkVo): boolean =>
  chunk.parsed?.text !== undefined ||
  !!chunk.note?.texts.length ||
  turnsOf(state, chunk).some(
    ({ reply, answers }) => reply?.text || answers.length > 0,
  );

/**
 * Стирает слова куска в черновике; реплика остаётся репликой, без текста, у
 * записи агента остаётся стадия.
 */
export function eraseWords(draft: SessionState, chunkId: string): void {
  for (const chunk of draft.chunks) {
    if (chunk.uuid !== chunkId) continue;
    delete chunk.parsed?.text;
    if (chunk.note) {
      chunk.note.texts = [];
      delete chunk.note.blocker;
    }
    for (const turn of turnsOf(draft, chunk)) {
      if (turn.reply) turn.reply.text = '';
      turn.answers = [];
    }
  }
}
