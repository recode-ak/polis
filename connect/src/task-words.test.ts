import { afterEach, describe, expect, it } from 'bun:test';
import type { DomainError, Result } from 'dmg-core';
import { expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { consumer } from './consumer.fixture';
import { LiveService } from './live-service.fixture';

// Слова закрытой задачи глазами приложения: по сети и в памяти — одно и то же.

const [ANNA, TASK] = [testUuid(1), testUuid('task')];
const anna = { personId: ANNA, name: 'Анна' };

const dir = useTempDir('open-polis-words-');
let service: LiveService | undefined;
afterEach(async () => {
  await service?.down();
  service = undefined;
});

type App = ReturnType<typeof consumer>;
type Opened = { readonly app: App; readonly polisId: string };
const onService = async (): Promise<Opened> => {
  const people = [person({ uuid: ANNA, name: 'Анна', telegramId: 1 })];
  service = new LiveService(dir().path, { people });
  const made = await service.act(ANNA, 'registerPolis', {
    ...{ name: 'Мастерская', leaderId: ANNA, basis: 'Пример' },
  });
  const { polisId } = made as { polisId: string };
  const { url } = service;
  return { polisId, app: consumer({ url, app: 'shop' }) };
};
const inMemory = async (): Promise<Opened> => {
  const polisId = testUuid('polis');
  const companies = [{ polisId, name: 'Мастерская', leader: anna }];
  return { polisId, app: consumer({ companies }) };
};

const send = async <T = object>(app: App, uc: string, input: object) =>
  expectOk(
    (await app.ask('projects', uc, input, ANNA)) as Result<T, DomainError>,
  );
/** Анна закрыла свою задачу и сказала, что сделала. */
const finish = async ({ app, polisId }: Opened) => {
  const content = { polisId, text: 'Купить клей', assigneeId: ANNA };
  await send(app, 'createTask', { taskId: TASK, ...content });
  await send(app, 'completeTask', { taskId: TASK, words: 'Купила клей' });
};
const at = expect.any(Number);

describe.each([
  ['живой сервис', onService],
  ['в памяти', inMemory],
] as const)('%s: слова закрытой задачи', (_, open) => {
  it('сказаны, исправлены, стёрты: ответ один и тот же', async () => {
    const opened = await open();
    const { app } = opened;
    const read = async () =>
      (await send<{ closed?: object }>(app, 'getTask', { taskId: TASK }))
        .closed;
    await finish(opened);
    const said = { by: anna, at };
    const words = { text: 'Купила клей', at };
    expect(await read()).toEqual({ ...said, words });

    const text = 'Купила два';
    await send(app, 'sayTaskWords', { taskId: TASK, text });
    const now = { text, at, previous: [words] };
    expect(await read()).toEqual({ ...said, words: now });

    await send(app, 'eraseTaskWords', { taskId: TASK });
    expect(await read()).toEqual({ ...said, wordsErasedAt: at });
  });
});
