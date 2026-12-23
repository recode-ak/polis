import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import {
  expectErr,
  expectOk,
  TEST_NOW,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { USER_NAME_DEFAULT } from 'open-users';
import { person } from 'open-users/connect';
import { consumer } from './consumer.fixture';
import { LiveService } from './live-service.fixture';

// Приложение на живом сервисе: настоящий HTTP на этой же машине.

const [ANNA, BORIS, VERA] = [testUuid(1), testUuid(2), testUuid(3)];
const [STRANGER, UNNAMED] = [testUuid(9), testUuid(4)];

const dir = useTempDir('open-polis-');
let service: LiveService;
let polisId: string;

beforeEach(async () => {
  service = new LiveService(dir().file('polis.polis.json'), {
    people: [
      person({ uuid: ANNA, name: 'Анна', telegramId: 1 }),
      person({ uuid: BORIS, name: 'Борис', telegramId: 2 }),
      person({ uuid: VERA, name: 'Вера', telegramId: 3 }),
      person({
        uuid: UNNAMED,
        name: USER_NAME_DEFAULT,
        nameSource: 'default',
        telegramId: 4,
      }),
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

  it('человек не назвался — без имени, а не заглушкой сервиса людей', async () => {
    const input = { polisId, personId: UNNAMED, basis: 'Дело', voice: false };
    await service.act(ANNA, 'acceptMember', input);

    const { members } = expectOk(await live().polis({ polisId }));

    const people = members.map(({ person: who }) => who);
    expect(people).toContainEqual({ personId: UNNAMED });
  });

  it('компании нет — POLIS_NOT_FOUND, в журнале — имя приложения; связи нет — «недоступен»', async () => {
    const app = live();
    expectErr(await app.polis({ polisId: STRANGER }), 'POLIS_NOT_FOUND');
    expect(service.operations.at(-1)?.trace.channel?.name).toBe('shop');

    await service.down();

    expectErr(await app.polis({ polisId }), 'SERVICE_UNAVAILABLE');
  });

  // Сроки сравниваются, а не ждутся: `AbortSignal.timeout` — свой.
  describe('сроки', () => {
    let waits: number[];
    /** Срок вышел: часы приложения ушли на него, а ждать не пришлось. */
    let expired: ((ms: number) => void) | undefined;
    let timeout: ReturnType<typeof spyOn<typeof AbortSignal, 'timeout'>>;
    beforeEach(() => {
      waits = [];
      expired = undefined;
      timeout = spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
        waits.push(ms);
        if (expired === undefined) return new AbortController().signal;
        expired(ms);
        return AbortSignal.abort(new DOMException('срок', 'TimeoutError'));
      });
    });
    afterEach(() => timeout.mockRestore());

    // Сервис людей завис — polis отдаёт компанию без имён, но не раньше их
    // срока: приложению, которое ждёт столько же, досталось бы «недоступен».
    it('приложение ждёт polis дольше, чем polis — людей', async () => {
      const people = { url: 'http://127.0.0.1:1', app: 'polis' };
      const nameless = new LiveService(dir().file('polis.polis.json'), people);
      try {
        const app = consumer({ url: nameless.url, app: 'shop' });
        const { leader } = expectOk(await app.polis({ polisId }));
        expect(leader).toEqual({ personId: ANNA });
      } finally {
        await nameless.down();
      }

      const [forPolis = 0, forPeople = 0] = waits;
      expect(waits).toHaveLength(2);
      expect(forPolis - forPeople).toBeGreaterThanOrEqual(1000);
    });

    it('чтение дождалось срока — следующие к сервису не идут, через 10 с идут', async () => {
      const app = live();
      let now = TEST_NOW;
      expired = (ms) => {
        now += ms;
        app.setNow(now);
      };
      expectErr(await app.polis({ polisId }), 'SERVICE_UNAVAILABLE');
      expired = undefined;

      const { payload } = expectErr(await app.list(), 'SERVICE_UNAVAILABLE');
      expect(payload).toEqual({ service: 'polis' });
      expectErr(await app.history(polisId), 'SERVICE_UNAVAILABLE');
      expect(waits).toHaveLength(1);

      app.setNow(now + 10_000);
      expectOk(await app.polis({ polisId }));
      expectOk(await app.list());
    });
  });
});
