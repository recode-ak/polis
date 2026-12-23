import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  expectErr,
  expectOk,
  TEST_NOW,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { consumer } from './consumer.fixture';
import { LiveService } from './live-service.fixture';

// Приложение на живом сервисе: настоящий HTTP на этой же машине.

const [ANNA, BORIS, VERA] = [testUuid(1), testUuid(2), testUuid(3)];
const STRANGER = testUuid(9);

const dir = useTempDir('open-polis-');
let service: LiveService;
let polisId: string;

beforeEach(async () => {
  service = new LiveService(dir().file('polis.polis.json'), {
    people: [
      person({ uuid: ANNA, name: 'Анна', telegramId: 1 }),
      person({ uuid: BORIS, name: 'Борис', telegramId: 2 }),
      person({ uuid: VERA, name: 'Вера', telegramId: 3 }),
    ],
  });
  const input = { name: 'Мастерская', description: 'Чиним мебель' };
  const made = await service.act(ANNA, 'registerPolis', input);
  ({ polisId } = made as { polisId: string });
});
afterEach(() => service.down());

const live = () => consumer({ url: service.url, app: 'shop' });

describe('polis({ url, app }) — живой сервис', () => {
  it('смена источника: заведённая операциями и та же в памяти отвечают одинаково', async () => {
    const lead = (uc: string, input: object) =>
      service.act(ANNA, uc, { polisId, ...input });
    await lead('setVoicePath', { text: 'Сделать дело.' });
    const accept = { basis: 'Пример' };
    await lead('acceptMember', { ...accept, personId: BORIS, voice: true });
    await lead('acceptMember', { ...accept, personId: VERA, voice: false });

    const memory = consumer({
      companies: [
        {
          polisId,
          name: 'Мастерская',
          description: 'Чиним мебель',
          voicePath: 'Сделать дело.',
          leader: { personId: ANNA, name: 'Анна' },
          members: [
            { personId: BORIS, name: 'Борис', voice: true },
            { personId: VERA, name: 'Вера', voice: false },
          ],
          since: TEST_NOW,
        },
      ],
    });
    const answers = async (app: typeof memory) => [
      expectOk(await app.polis({ polisId })),
      expectOk(await app.polis({ name: 'Мастерская' })),
      expectOk(await app.history(polisId)),
      expectOk(await app.list()),
    ];

    expect(await answers(memory)).toStrictEqual(await answers(live()));
  });

  it('компании нет — POLIS_NOT_FOUND, в журнале — имя приложения; связи нет — «недоступен»', async () => {
    const app = live();
    expectErr(await app.polis({ polisId: STRANGER }), 'POLIS_NOT_FOUND');
    expect(service.operations.at(-1)?.trace.channel?.name).toBe('shop');

    await service.down();

    expectErr(await app.polis({ polisId }), 'SERVICE_UNAVAILABLE');
  });

  // Сервис сам ждёт людей до 3 с и отвечает без имён: клиент ждёт дольше.
  it('ответ через 3,5 с принят', async () => {
    service.around = async (run) => {
      await Bun.sleep(3500);
      return run();
    };
    expectOk(await live().polis({ polisId }));
  }, 10_000);
});
