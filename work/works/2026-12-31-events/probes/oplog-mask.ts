/**
 * Проба фазы 4: что остаётся в журнале операций, когда слова человека пришли
 * под незнакомым именем поля; так решено
 * платформой (R-115, D-174). Настоящий сервис в этом процессе, данные — временный каталог.
 *
 *   bun work/works/2026-12-31-events/probes/oplog-mask.ts
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Identified, SystemCaller, Trace } from 'dmg-core';
import { AwaitingBus, MemoryLogger, testUuid } from 'dmg-core/testing';
import { App } from '../../../../runners/assembly/src/app';
import {
  ACTIVITY,
  openedReview,
  SCHOOL,
  serviceAt,
  VERA,
} from '../../../../scripts/service.fixture';

const dir = mkdtempSync(join(tmpdir(), 'polis-oplog-'));
const app = new App(
  { mode: 'test', dataDir: dir, users: { people: [] } },
  { bus: new AwaitingBus(), logger: new MemoryLogger() },
);
const school = new SystemCaller<Identified>({
  ...{ module: 'groups', kind: 'job', name: 'sync' },
});

/** Операция; потом — её последняя запись в журнале. */
async function logged(uc: string, input: object) {
  const channel = { name: SCHOOL };
  const trace = Trace.fromRequest({ requestId: testUuid(uc), channel });
  const said = { uc, input };
  const { ok } = await app.dispatchByName('activities', said, school, trace);
  const lines = readdirSync(join(dir, 'oplog'), { recursive: true })
    .map((name) => join(dir, 'oplog', String(name)))
    .filter((path) => path.endsWith('.jsonl'))
    .flatMap((path) => readFileSync(path, 'utf8').trim().split('\n'))
    .map((line) => JSON.parse(line));
  const last = lines.filter((line) => line.op === uc).at(-1);
  console.log(`${uc}: ${ok ? 'принято' : 'отказ'}\n  вход в журнале:`);
  console.log(`  ${JSON.stringify(last?.input ?? lines.at(-1))}`);
  return JSON.stringify(last);
}

const WORDS = 'слова-о-человеке';
try {
  await openedReview(serviceAt(dir));
  const known = { activityId: ACTIVITY, text: WORDS };
  const mine = await logged('editActivity', known);
  const unknown = { activityId: ACTIVITY, txt: WORDS };
  const other = await logged('editActivity', unknown);
  const people = { activityId: ACTIVITY, persons: [VERA] };
  await logged('inviteToActivity', people);
  console.log(`под своим именем слова видны — ${mine.includes(WORDS)}`);
  console.log(`под незнакомым — ${other.includes(WORDS)}`);
} finally {
  rmSync(dir, { recursive: true });
}
