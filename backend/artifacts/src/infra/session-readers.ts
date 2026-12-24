import type { SessionReaders } from '../session/session-reader';
import { ClaudeCodeReader } from './claude-code.reader';
import { PiReader } from './pi.reader';

/** Читатели всех агентов, чьи сессии принимает polis. */
export const sessionReaders: SessionReaders = {
  'claude-code': new ClaudeCodeReader(),
  pi: new PiReader(),
};
