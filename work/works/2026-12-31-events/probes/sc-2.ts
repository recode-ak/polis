/**
 * Проба фазы 3: SC-2 на настоящем процессе сервиса через `open-polis`, с
 * перезапуском посреди пути; потом тот же каталог, но база — как до фазы 3,
 * без подписи роли: что ответит новый код. Данные — временный каталог.
 *
 *   bun work/works/2026-12-31-events/probes/sc-2.ts
 */
import { Database } from 'bun:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { type Identified, UserCaller } from 'dmg-core';
import { MemoryLogger, testTrace, testUuid } from 'dmg-core/testing';
import { ActivitiesModuleDef } from 'open-polis/activities';
import { person } from 'open-users/connect';
import { consumer } from '../../../../connect/src/consumer.fixture';
import { App } from '../../../../runners/assembly/src/index';

const ROOT = resolve(import.meta.dir, '../../../..');
const dir = mkdtempSync(join(tmpdir(), 'polis-sc-2-'));
const [ANNA, VERA, MARK] = [testUuid(1), testUuid(2), testUuid(3)];
const people = [ANNA, VERA, MARK].map((uuid, at) =>
  person({ uuid, name: `Человек ${at}`, telegramId: at + 1 }),
);
const say = (what: string, value: unknown) =>
  console.log(`${what}: ${JSON.stringify(value)}`);

type Result = { ok: boolean; value?: unknown; error?: { code: string } };
const must = async (res: Promise<unknown>) => {
  const { ok, value, error } = (await res) as Result;
  if (!ok) throw new Error(`отказ: ${error?.code}`);
  return value as Record<string, unknown>;
};

/** Настоящий сервис; ждёт строку с адресом, а не поднялся — код выхода. */
async function serve() {
  const { USERS_URL: _, FEED_URL: __, INTAKE_PORT: ___, ...env } = process.env;
  const proc = Bun.spawn(['bun', join(ROOT, 'runners/service/src/main.ts')], {
    env: { ...env, APP_DATA_DIR: dir, APP_MODE: 'development', APP_PORT: '0' },
    ...{ stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
  });
  const { value } = await proc.stdout.getReader().read();
  const url = /http:\S+\d/.exec(new TextDecoder().decode(value))?.[0];
  return { proc, url };
}

let live: Awaited<ReturnType<typeof serve>> | undefined;
const stop = async () => {
  live?.proc.kill('SIGTERM');
  await live?.proc.exited;
};
try {
  await Bun.write(join(dir, 'users.json'), JSON.stringify(people));
  const app = new App(
    { mode: 'test', dataDir: dir, users: { people } },
    { logger: new MemoryLogger() },
  );
  const place = { name: 'Школа', leaderId: ANNA, basis: 'Проба' };
  const { polisId } = await must(
    app.dispatchByName(
      'polis',
      { uc: 'registerPolis', input: { ...place, ownerApp: 'open-school' } },
      new UserCaller<Identified>({ uuid: ANNA }),
      testTrace(),
    ),
  );
  live = await serve();
  const from = () => consumer({ url: live?.url ?? '', app: 'open-school' });
  const M = ActivitiesModuleDef.name;
  const [id, met, missed] = ['goal', 'met', 'missed'].map((n) => testUuid(n));
  const goal = { projectId: id, polisId, name: 'Магазин', result: 'Готов' };
  await must(
    from().alone('projects', 'createProject', { ...goal, managerId: ANNA }),
  );
  const count = async (what: string) => {
    const input = { personIds: [VERA, MARK] };
    say(what, await must(from().ask(M, 'countActivities', input)));
  };
  for (const activityId of [met, missed]) {
    const pair = {
      ...{ activityId, about: { kind: 'project', id }, kind: 'pair' },
      title: 'Пара',
      people: [
        { personId: MARK, as: { code: 'helper', label: 'помогает' } },
        { personId: VERA, as: { code: 'novice', label: 'учится' } },
      ],
    };
    await must(from().alone(M, 'openActivity', pair));
  }
  for (const personId of [MARK, VERA]) {
    const done = { activityId: met, personId, state: 'done' };
    await must(from().pass(M, 'markActivity', done, MARK));
  }
  await count('Марк отметил обоих');
  await stop();
  live = await serve();
  const one = { activityId: met };
  say('Вера', await must(from().ask(M, 'sayAbsent', one, VERA)));
  const own = (await from().ask(M, 'sayAbsent', one, MARK)) as Result;
  say('Марк о себе', own.error?.code);
  for (const activityId of [met, missed]) {
    const ended = { activityId, outcome: 'failed' };
    await must(from().alone(M, 'closeActivity', ended));
  }
  await count('Вера сказала «меня не было», обе не состоялись');
  await stop();

  const db = new Database(join(dir, 'activities.db'));
  db.run('DROP INDEX person_line');
  db.run('ALTER TABLE person DROP COLUMN label');
  db.run('CREATE INDEX person_state ON person (person, state)');
  db.close();
  live = await serve();
  say('база без подписи роли: сервис поднялся', live.url !== undefined);
  if (live.url) {
    const input = { personIds: [VERA] };
    const got = (await from().ask(M, 'countActivities', input)) as Result;
    say('счёт', got.error?.code ?? 'ответил');
    const listed = (await from().ask(M, 'listActivities', {})) as Result;
    say('список', listed.error?.code ?? 'ответил');
  }
  await stop();
  const text = await new Response(live.proc.stderr).text();
  say('код выхода', live.proc.exitCode);
  console.log(text.slice(0, 900));
} finally {
  await stop();
  rmSync(dir, { recursive: true });
}
