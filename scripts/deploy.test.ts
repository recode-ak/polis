import { Database } from 'bun:sqlite';
import { expect, it } from 'bun:test';
import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { testUuid, useTempDir } from 'dmg-core/testing';
import {
  foundedSchool,
  openedReview,
  school,
  serviceAt,
  VERA,
  vera,
} from './service.fixture';

const ROOT = join(import.meta.dir, '..');
const [ROUND, ASKED] = [testUuid('round'), testUuid('asked')];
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

/** Круг из одной Веры: ответила и закончила, весть ждёт шину. */
async function answered(): Promise<void> {
  const act = serviceAt(join(dir().path, 'data'));
  const polisId = await foundedSchool(act);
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

/** Код рядом с данными, как на сервере. */
function linkCode(): void {
  for (const name of ['backend', 'node_modules', 'platform']) {
    symlinkSync(join(ROOT, name), join(dir().path, name));
  }
}

it('readable: базу с кругом и ждущей вестью открывает, как сервис; негодная запись — отказ', async () => {
  linkCode();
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

it('readable: мероприятие читает; негодная запись — отказ', async () => {
  linkCode();
  await openedReview(serviceAt(join(dir().path, 'data')));
  expect(readable()).toEqual({ code: 0, said: '' });
  const db = new Database(join(dir().path, 'data/activities.db'));
  db.run("UPDATE activity SET state = json_remove(state, '$.uuid')");
  db.close();
  const { code, said } = readable();
  expect(code).not.toBe(0);
  expect(said).toContain('Мероприятие');
}, 60_000);
