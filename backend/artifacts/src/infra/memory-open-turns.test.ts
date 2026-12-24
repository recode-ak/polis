import { expect, it } from 'bun:test';
import type { OpenTurn, SessionSource } from '@polis/domain/artifacts';
import { testUuid } from 'dmg-core/testing';
import { MemoryOpenTurns } from './memory-open-turns';

const source: SessionSource = {
  personId: testUuid('ann'),
  agent: 'claude-code',
  session: 's-1',
};
const open: OpenTurn = { kept: 10, next: 20, broken: 0 };

it('MemoryOpenTurns: ход — у своего человека, сессии и файла и с того же места', () => {
  const turns = new MemoryOpenTurns();
  turns.keep(source, 'a.jsonl', open);

  expect(turns.find(source, 'a.jsonl', 10)).toEqual(open);
  expect(turns.find(source, 'a.jsonl', 0)).toBeUndefined();
  expect(turns.find(source, 'b.jsonl', 10)).toBeUndefined();
  for (const other of [{ personId: testUuid('oleg') }, { session: 's-2' }]) {
    const found = turns.find({ ...source, ...other }, 'a.jsonl', 10);
    expect(found).toBeUndefined();
  }
  // Имена не слипаются: `s-1` и `a.jsonl` — не `s-1a` и `.jsonl`.
  const merged = { ...source, session: 's-1a' };
  expect(turns.find(merged, '.jsonl', 10)).toBeUndefined();

  turns.keep(source, 'a.jsonl', undefined);
  expect(turns.find(source, 'a.jsonl', 10)).toBeUndefined();
});
