// Запуск из корня репо: bun work/works/2026-12-28-person-participations/probes/measure.ts < /dev/null
// Замер listPersonParticipations: 60 полисов, 1200 участий, сервис за HTTP, данные во временном каталоге.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GuestCaller, type Identified, UserCaller } from 'dmg-core';
import { HttpCommandTransport } from 'dmg-core/app';
import {
  AwaitingBus,
  expectOk,
  MemoryLogger,
  testTrace,
  testUuid,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from '../../../../runners/assembly/src/app';
import { PolisServer } from '../../../../runners/service/src/polis-server';

const [POLISES, IN_EACH, PEOPLE, SECONDS] = [60, 20, 100, 5];
const LEADER = testUuid('leader');
const ids = Array.from({ length: PEOPLE }, (_, at) => testUuid(`p${at}`));
const people = [LEADER, ...ids].map((uuid, at) =>
  person({ uuid, name: `Человек ${at}`, telegramId: at + 1 }),
);
const dataDir = mkdtempSync(join(tmpdir(), 'polis-measure-'));
const logger = new MemoryLogger();
const app = new App(
  { mode: 'test', dataDir, users: { people } },
  { bus: new AwaitingBus(), logger },
);
const act = async (uc: string, input: object) =>
  expectOk(
    await app.dispatchByName(
      'polis',
      { uc, input },
      new UserCaller({ uuid: LEADER }),
      testTrace(),
    ),
  ) as { polisId: string };

const basis = 'замер';
const lead = { leaderId: LEADER, basis };
const { polisId: parentId } = await act('registerPolis', {
  ...{ name: 'Школа', ...lead },
});
// Школа — первый из шестидесяти; участников в каждом по двадцать.
const all = [parentId];
for (let no = 1; no < POLISES; no += 1) {
  const place = { parentId, kind: 'project', name: `Поток ${no}`, ...lead };
  all.push((await act('foundPolis', place)).polisId);
}
for (const [no, polisId] of all.entries()) {
  for (let at = 0; at < IN_EACH; at += 1) {
    const personId = ids[(no * IN_EACH + at) % PEOPLE];
    await act('addParticipant', { polisId, personId, basis });
  }
}

const server = PolisServer.start(app, 0, logger);
const spec = { url: server.url, app: 'shop', logger, timeoutMs: 30_000 };
const transport = new HttpCommandTransport<Identified>(spec);
const guest = new GuestCaller<Identified>();
const ask = async (uc: string, input: object) =>
  expectOk(await transport.send('polis', { uc, input }, guest, testTrace()));
const run = async (uc: string, inputs: readonly object[], lanes: number) => {
  let done = 0;
  const end = performance.now() + SECONDS * 1000;
  const lane = async () => {
    while (performance.now() < end) {
      await ask(uc, inputs[done++ % inputs.length] ?? {});
    }
  };
  await Promise.all(Array.from({ length: lanes }, lane));
  console.log(`${uc}, разом ${lanes}: ${Math.round(done / SECONDS)} в с`);
};
try {
  const one = await ask('listPersonParticipations', { personId: ids[0] });
  console.log('ответ об одном:', JSON.stringify(one).slice(0, 300));
  const mine = ids.map((personId) => ({ personId, parentId }));
  for (const lanes of [1, 8]) {
    await run('listPersonParticipations', mine, lanes);
    const polises = all.map((polisId) => ({ polisId }));
    await run('getParticipants', polises, lanes);
  }
} finally {
  await server.stop();
  rmSync(dataDir, { recursive: true, force: true });
}
