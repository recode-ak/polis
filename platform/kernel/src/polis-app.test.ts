import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { POLIS_APP } from './app-name';

const GUIDE = join(import.meta.dir, '../../../docs/guides/connect-screens.md');

// С другим именем издателя приложение не получит ни одной вести, и молча.
it('гайд экранов называет издателя именем сервиса у шины', () => {
  const guide = readFileSync(GUIDE, 'utf8');

  expect(guide.match(/^\s*name: '([^']+)', \/\/ издатель/m)?.[1]).toBe(
    POLIS_APP,
  );
});
