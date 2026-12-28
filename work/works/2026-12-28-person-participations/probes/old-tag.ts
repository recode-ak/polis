// Запускает old-tag.sh: единственный аргумент — каталог с прежним тегом.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DomainError, Result } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import * as nowClient from '../../../../connect/src/consumer.fixture';
import * as nowService from '../../../../connect/src/live-service.fixture';

type Kit = typeof nowClient & typeof nowService;
const now: Kit = { ...nowClient, ...nowService };
const from = process.argv[2];
if (!from) throw new Error('Нужен каталог прежнего тега');
const old: Kit = {
  ...(await import(`${from}/connect/src/consumer.fixture.ts`)),
  ...(await import(`${from}/connect/src/live-service.fixture.ts`)),
};

const [ANNA, VERA] = [testUuid(1), testUuid(3)];
const people = [
  person({ uuid: ANNA, name: 'Анна', telegramId: 1 }),
  person({ uuid: VERA, name: 'Вера', telegramId: 3 }),
];
const basis = 'проба';

/** Принимающая названа и ушла; все чтения о ней — клиентом. */
async function check(title: string, client: Kit, server: Kit) {
  const dir = mkdtempSync(join(tmpdir(), 'polis-old-tag-'));
  const service = new server.LiveService(dir, { people });
  const act = async <T>(uc: string, input: object, module?: string) =>
    (await service.act(ANNA, uc, input, module)) as T;
  try {
    const { polisId } = await act<{ polisId: string }>('registerPolis', {
      ...{ name: 'Школа', leaderId: ANNA, basis },
    });
    const vera = { polisId, personId: VERA, basis };
    await act('addParticipant', vera);
    const { projectId } = await act<{ projectId: string }>(
      'createProject',
      { polisId, name: 'Сайт', result: 'Есть', managerId: ANNA },
      'projects',
    );
    const named = { projectId, acceptorId: VERA, reason: basis };
    await act('assignAcceptor', named, 'projects');
    await act('endParticipation', vera);

    const app = client.consumer({ url: service.url, app: 'shop' });
    const read = async (module: string, uc: string, input: object) => {
      const res = (await app.ask(module, uc, input)) as Result<
        unknown,
        DomainError
      >;
      return res.ok ? 'ok' : res.error.code;
    };
    console.log(title);
    for (const [module, uc, input] of [
      ['polis', 'getPolis', { polisId }],
      ['polis', 'listPolises', {}],
      ['polis', 'getParticipants', { polisId }],
      ['projects', 'getProject', { projectId }],
      ['projects', 'listProjects', { polisId }],
      ['history', 'getHistory', { objectId: projectId }],
      ['polis', 'listPersonParticipations', { personId: VERA }],
    ] as const) {
      const said = await read(module, uc, input).catch(
        (error: unknown) => `нет у клиента: ${String(error).split('\n')[0]}`,
      );
      console.log(`  ${uc}: ${said}`);
    }
    const { acceptor, ...deal } = expectOk(await app.project(projectId));
    const left = 'acceptorLeft' in deal ? deal.acceptorLeft : 'поля нет';
    console.log(`  acceptor: ${acceptor?.name}, acceptorLeft: ${left}`);
  } finally {
    await service.down();
    rmSync(dir, { recursive: true, force: true });
  }
}

await check('прежний клиент, новый сервис', old, now);
await check('новый клиент, прежний сервис', now, old);
