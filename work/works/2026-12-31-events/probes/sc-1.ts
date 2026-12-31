/**
 * Проба фазы 1: SC-1 до закрытия на настоящем процессе сервиса через
 * `open-polis`. Данные — свежий временный каталог.
 *
 *   bun work/works/2026-12-31-events/probes/sc-1.ts
 */
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { type Identified, UserCaller } from 'dmg-core';
import { MemoryLogger, testTrace, testUuid } from 'dmg-core/testing';
import { ActivitiesModuleDef } from 'open-polis/activities';
import { person } from 'open-users/connect';
import { consumer } from '../../../../connect/src/consumer.fixture';
import { App } from '../../../../runners/assembly/src/index';

const ROOT = resolve(import.meta.dir, '../../../..');
const dir = mkdtempSync(join(tmpdir(), 'polis-sc-1-'));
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

/** Настоящий сервис; ждёт строку с адресом. */
async function serve() {
  const { USERS_URL: _, FEED_URL: __, INTAKE_PORT: ___, ...env } = process.env;
  const proc = Bun.spawn(['bun', join(ROOT, 'runners/service/src/main.ts')], {
    env: { ...env, APP_DATA_DIR: dir, APP_MODE: 'development', APP_PORT: '0' },
    stdout: 'pipe',
    stderr: 'inherit',
  });
  const { value } = await proc.stdout.getReader().read();
  const url = /http:\S+\d/.exec(new TextDecoder().decode(value))?.[0];
  if (!url) throw new Error('сервис не поднялся');
  return { proc, url };
}

let live: Awaited<ReturnType<typeof serve>> | undefined;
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
  say(
    'базы после запуска',
    readdirSync(dir).filter((f) => f.endsWith('.db')),
  );
  const school = consumer({ url: live.url, app: 'open-school' });
  const [M, id, activityId] = [
    ActivitiesModuleDef.name,
    testUuid('goal'),
    testUuid('activity'),
  ];
  const goal = { projectId: id, polisId, name: 'Магазин', result: 'Готов' };
  await must(
    school.alone('projects', 'createProject', { ...goal, managerId: ANNA }),
  );
  const act = async (by: string, uc: string, input: object) =>
    say(uc, await must(school.pass(M, uc, { activityId, ...input }, by)));
  const as = { code: 'peer', label: 'прошёл шаг' };
  await act(ANNA, 'openActivity', {
    ...{ about: { kind: 'project', id }, kind: 'review', title: 'Форма' },
    people: [{ personId: VERA, as }],
  });
  await act(ANNA, 'inviteToActivity', { people: [{ personId: MARK, as }] });
  const mark = (by: string, personId: string, state: string, more = {}) =>
    act(by, 'markActivity', { personId, state, ...more });
  await mark(VERA, VERA, 'taken');
  await mark(MARK, MARK, 'declined');
  await mark(VERA, VERA, 'done', { answer: { code: 'fix', label: 'Правки' } });
  await mark(ANNA, VERA, 'again');
  await mark(VERA, VERA, 'done', { answer: { code: 'fine', label: 'Да' } });

  // Перезапуск посреди пути: записанное переживает процесс.
  live.proc.kill('SIGTERM');
  say('код остановки', await live.proc.exited);
  live = await serve();
  const again = consumer({ url: live.url, app: 'open-school' });
  say(
    'closeActivity',
    await must(
      again.pass(M, 'closeActivity', { activityId, outcome: 'done' }, ANNA),
    ),
  );
  console.log(
    JSON.stringify(
      await must(again.ask(M, 'getActivity', { activityId })),
      null,
      1,
    ),
  );
} finally {
  live?.proc.kill('SIGTERM');
  await live?.proc.exited;
  rmSync(dir, { recursive: true });
}
