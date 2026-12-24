import type { WorkArDef } from '@polis/domain/labor';
import type { StateOf } from 'dmg-core';
import { testUuid } from 'dmg-core/testing';

export const T0 = Date.UTC(2027, 0, 11, 9);
export const PROJECT = testUuid('project');
export const ANN = testUuid('ann');

type WorkRow = StateOf<typeof WorkArDef>;

/** Запись, чья работа кончилась в `endedAt`. */
export const workRow = (
  name: string,
  endedAt = T0,
  part: Partial<WorkRow> = {},
): WorkRow => ({
  uuid: testUuid(name),
  createdAt: endedAt + 1,
  updatedAt: endedAt + 1,
  version: 0,
  sessionId: testUuid('session'),
  personId: ANN,
  projectId: PROJECT,
  agent: 'claude-code',
  turns: [{ startedAt: endedAt - 60_000, endedAt }],
  parsedAt: endedAt,
  model: 'm-1',
  text: { topic: 'Вход', phrase: `сделано ${name}` },
  cut: [],
  ...part,
});
