import { Database } from 'bun:sqlite';
import { expect, it } from 'bun:test';
import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Caller,
  type Identified,
  SystemCaller,
  Trace,
  UserCaller,
} from 'dmg-core';
import {
  AwaitingBus,
  expectOk,
  MemoryLogger,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from '../runners/assembly/src/app';

const ROOT = join(import.meta.dir, '..');
const [ROUND, ASKED] = [testUuid('round'), testUuid('asked')];
const VERA = testUuid('vera');
const SCHOOL = 'open-school';
const dir = useTempDir('deploy-');

/** Проверка чтения из `deploy.sh` — над своим каталогом данных. */
function readable(): { code: number | null; said: string } {
  const only = `eval "$(sed -n '/^readable()/,/^}/p' "$1")"; BUN=bun; readable`;
  const script = join(ROOT, 'scripts/deploy.sh');
  const run = Bun.spawnSync(['bash', '-c', only, 'readable', script], {
    cwd: dir().path,
    stdin: 'ignore',
  });
  return { code: run.exitCode, said: `${run.stdout}${run.stderr}` };
}

const vera = new UserCaller<Identified>({ uuid: VERA });
const school = new SystemCaller<Identified>({
  ...{ module: 'groups', kind: 'job', name: 'sync' },
});

/** Круг из одной Веры: ответила и закончила, весть ждёт шину. */
async function answered(): Promise<void> {
  const users = {
    people: [person({ uuid: VERA, name: 'Вера', telegramId: 1 })],
  };
  const dataDir = join(dir().path, 'data');
  const app = new App(
    { mode: 'test', dataDir, users, feedUrl: 'http://127.0.0.1:1' },
    { bus: new AwaitingBus(), logger: new MemoryLogger() },
  );
  const act = async (path: string, input: object, by: Caller<Identified>) => {
    const [module = '', uc = ''] = path.split('.');
    const channel = { name: SCHOOL };
    const trace = Trace.fromRequest({ requestId: path, channel });
    return expectOk(await app.dispatchByName(module, { uc, input }, by, trace));
  };
  const own = { name: 'Школа', leaderId: VERA, basis: 'так решили' };
  const made = await act(
    'polis.registerPolis',
    { ...own, ownerApp: SCHOOL },
    vera,
  );
  const { polisId } = made as { polisId: string };
  const question = { code: 'case', text: 'Как?', kind: 'words' };
  const week = { code: 'week', about: 'occasion', questions: [question] };
  const task = { kind: 'round.one', text: 'О неделе', refs: {} };
  await act(
    'questionnaires.openRound',
    {
      ...{ roundId: ROUND, polisId },
      occasion: { kind: 'week', key: 'w1', label: 'Неделя' },
      sheets: [{ code: 'one', parts: [week] }],
      asked: [{ askedId: ASKED, personId: VERA, sheet: 'one', task }],
    },
    school,
  );
  const said = { part: 'week', question: 'case', said: { words: 'Хорошо' } };
  await act('questionnaires.saveAnswer', { askedId: ASKED, ...said }, vera);
  await act('questionnaires.finishAnswer', { askedId: ASKED }, vera);
}

it('readable: базу с кругом и ждущей вестью открывает, как сервис; негодная запись — отказ', async () => {
  for (const name of ['backend', 'node_modules', 'platform']) {
    symlinkSync(join(ROOT, name), join(dir().path, name));
  }
  await answered();
  const db = new Database(join(dir().path, 'data/questionnaires.db'));
  const waiting = () =>
    db.query("SELECT name FROM dmg_event WHERE status = 'new'").all();
  const closed = [{ name: 'questionnaires.round.closed' }];
  expect(waiting()).toEqual(closed);
  expect(readable()).toEqual({ code: 0, said: '' });
  expect(waiting()).toEqual(closed);

  for (const table of ['round', 'answer']) {
    db.run(`UPDATE ${table} SET state = json_remove(state, '$.uuid')`);
    expect(readable().code).not.toBe(0);
    db.run(`UPDATE ${table} SET state = json_set(state, '$.uuid', uuid)`);
  }
  expect(readable().code).toBe(0);
  db.close();
}, 60_000);
