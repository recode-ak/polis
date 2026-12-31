import { beforeEach, describe, expect, it } from 'bun:test';
import { GuestCaller } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  ALONE,
  as,
  BY_MENTOR,
  BY_STUDENT,
  behind,
  MENTOR,
  type OpenInput,
  openInput,
  POLIS,
  QuestionnairesStand,
  ROUND,
  SCHOOL,
  STUDENT,
  T0,
  T1,
} from '../../questionnaires.fixture';

let stand: QuestionnairesStand;
beforeEach(() => {
  stand = new QuestionnairesStand();
});

/** Ни круга, ни задач. */
async function expectNothing(roundId = ROUND): Promise<void> {
  expect(await stand.roundRepo.findById(roundId)).toBeUndefined();
  expect(stand.projects.received).toEqual([]);
}

describe('OpenRoundUc', () => {
  it('круг записан, у каждого — своя задача с ключом askedId, без цели', async () => {
    expect(expectOk(await stand.open())).toEqual({ opened: true });
    const round = await stand.roundRepo.findById(ROUND);
    expect(round?.details(T0)).toMatchObject({ app: SCHOOL, openedAt: T0 });
    expect([...stand.tasks.values()]).toEqual([
      {
        ...{ kind: 'round.mentor', key: BY_MENTOR, text: 'О студентах' },
        ...{ refs: { a: '1' }, personIds: [MENTOR], polisId: POLIS },
      },
      {
        ...{ kind: 'round.student', key: BY_STUDENT, text: 'О себе' },
        ...{ refs: {}, personIds: [STUDENT], polisId: POLIS },
      },
    ]);
    expect(await stand.taskStates()).toEqual(['open', 'open']);
    expect(await stand.notices()).toEqual([]);
  });

  it('человек за вызовом не мешает', async () => {
    expectOk(await stand.open(openInput, behind(STUDENT)));
  });

  it('повтор с другой меткой её не ставит и не снимает', async () => {
    const plain = testUuid('plain');
    const usual = {
      ...{ ...openInput, roundId: plain },
      occasion: { ...openInput.occasion, key: 'plain' },
      asked: openInput.asked.map((each, at) => ({
        ...{ ...each, askedId: testUuid(`plain-${at}`) },
      })),
    };
    const marked = { ...openInput, personal: true as const };
    for (const input of [marked, openInput, usual]) {
      expectOk(await stand.open(input));
    }
    const again = await stand.open({ ...usual, personal: true });
    expect(expectOk(again)).toEqual({ opened: false });
    const first = await stand.roundRepo.findById(ROUND);
    const second = await stand.roundRepo.findById(plain);
    expect(first?.details(T0).personal).toBe(true);
    expect(second?.details(T0)).not.toHaveProperty('personal');
  });

  it('повтор: opened: false, задач не просит, верна первая запись', async () => {
    expectOk(await stand.open());
    const before = await stand.roundRepo.findById(ROUND);
    const asked = stand.projects.received.length;
    stand.ctx.setNow(T1);
    const { occasion } = openInput;
    const other: OpenInput = {
      ...{ ...openInput, asked: openInput.asked.slice(0, 1) },
      occasion: { ...occasion, label: 'Иначе' },
    };
    expect(expectOk(await stand.open(other))).toEqual({ opened: false });
    const after = await stand.roundRepo.findById(ROUND);
    expect(after?.snapshot()).toEqual(before?.snapshot() as never);
    expect(stand.projects.received).toHaveLength(asked);
  });

  it.each([
    ['другой ключ повода', { occasion: { ...openInput.occasion, key: 'w2' } }],
    ['другой вид повода', { occasion: { ...openInput.occasion, kind: 'x' } }],
  ])('тот же roundId, %s — ROUND_ID_TAKEN', async (_name, more) => {
    expectOk(await stand.open());
    const res = await stand.open({ ...openInput, ...more });
    expect(expectErr(res, 'ROUND_ID_TAKEN').payload).toEqual({
      roundId: ROUND,
    });
  });

  it('askedId из другого круга — ROUND_ID_TAKEN с его id; ничего не записано', async () => {
    expectOk(await stand.open());
    const roundId = testUuid('second');
    const { length } = stand.projects.received;
    const res = await stand.open({ ...openInput, roundId });
    expect(expectErr(res, 'ROUND_ID_TAKEN').payload).toEqual({
      roundId: ROUND,
    });
    expect(await stand.roundRepo.findById(roundId)).toBeUndefined();
    expect(stand.projects.received).toHaveLength(length);
  });

  it.each([
    ['чужое', 'u7-dev'],
    ['cli', 'cli'],
    ['без подписи', null],
  ])('приложение не ведёт полис — %s — ACCESS_DENIED', async (_name, app) => {
    expectErr(await stand.open(openInput, ALONE, app), 'ACCESS_DENIED');
    await expectNothing();
  });

  it('хозяин у полиса не назван — без подписи тоже нельзя', async () => {
    stand.ownerApp = undefined;
    expectErr(await stand.open(openInput, ALONE, null), 'ACCESS_DENIED');
    await expectNothing();
  });

  it('повтор чужим приложением — ACCESS_DENIED', async () => {
    expectOk(await stand.open());
    expectErr(await stand.open(openInput, ALONE, 'u7-dev'), 'ACCESS_DENIED');
  });

  it('человек и гость сами кругов не открывают', async () => {
    const guest = new GuestCaller();
    expect((await stand.open(openInput, as(MENTOR))).ok).toBe(false);
    expect((await stand.open(openInput, guest)).ok).toBe(false);
    await expectNothing();
  });

  it('полиса нет, полис закрыт — отказ до записи', async () => {
    const polisId = testUuid('nowhere');
    const lost = await stand.open({ ...openInput, polisId });
    expect(expectErr(lost, 'POLIS_NOT_FOUND').payload).toEqual({ polisId });
    stand.polisClosed = true;
    expectErr(await stand.open(), 'POLIS_CLOSED');
    await expectNothing();
  });

  it('срок уходит и в задачи; уже прошёл — круг записан и закрыт, задач нет', async () => {
    expectOk(await stand.open({ ...openInput, expiresAt: T1 }));
    const until = [...stand.tasks.values()].map(({ expiresAt }) => expiresAt);
    expect(until).toEqual([T1, T1]);

    stand = new QuestionnairesStand();
    const late = await stand.open({ ...openInput, expiresAt: T0 });
    expect(expectOk(late)).toEqual({ opened: true });
    expect(stand.projects.received).toEqual([]);
    const { closed } = expectOk(await stand.round(ALONE));
    expect(closed).toEqual({ by: 'expired', at: T0 });
    expect(await stand.settle()).toEqual({ processed: 1, failed: 0 });
    expect(await stand.notices()).toHaveLength(1);
    // Прогону больше нечего делать.
    expect(await stand.settle()).toEqual({ processed: 0, failed: 0 });
  });

  it('повтор после срока — тот же круг, новый срок не читается', async () => {
    expectOk(await stand.open({ ...openInput, expiresAt: T1 }));
    stand.ctx.setNow(T1);
    const again = await stand.open({ ...openInput, expiresAt: T1 * 2 });
    expect(expectOk(again)).toEqual({ opened: false });
    const { expiresAt } = expectOk(await stand.round(ALONE));
    expect(expiresAt).toBe(T1);
  });
});

describe('OpenRoundUc: обрыв', () => {
  const points = [1, 2].flatMap((left) => [
    { left, when: 'before' as const },
    { left, when: 'after' as const },
  ]);
  const lag = `Задачи круга ${ROUND} отстали: SERVER_INTERNAL`;

  it.each(
    points.flatMap((point) => [
      { ...point, by: 'прогон' },
      { ...point, by: 'повтор' },
    ]),
  )(
    'на задаче $left, $when — успех, причина в журнале; доводит $by, вторых задач нет',
    async ({ by, ...point }) => {
      stand.breaks = { ...point };
      expect(expectOk(await stand.open())).toEqual({ opened: true });
      expect(stand.lags()).toEqual([lag]);
      // Сделанное до обрыва отмечено, сорвавшееся — нет.
      const marked = ['open', 'open'].fill('waiting', point.left - 1);
      expect(await stand.taskStates()).toEqual(marked);

      if (by === 'прогон')
        expect(await stand.settle()).toEqual({ processed: 1, failed: 0 });
      else expect(expectOk(await stand.open())).toEqual({ opened: false });
      expect(await stand.taskStates()).toEqual(['open', 'open']);
      expect([...stand.tasks.keys()]).toEqual([BY_MENTOR, BY_STUDENT]);
    },
  );

  it.each([
    ['закрылся', () => (stand.polisClosed = true)],
    ['перешёл к другому', () => (stand.ownerApp = 'u7-dev')],
    ['пропал', () => (stand.polisLost = true)],
  ])(
    'полис тем временем %s — повтор отвечает, задач не просит',
    async (_name, happen) => {
      stand.breaks = { left: 1, when: 'before' };
      expectOk(await stand.open());
      const { length } = stand.projects.received;
      happen();
      expect(expectOk(await stand.open())).toEqual({ opened: false });
      expect(stand.projects.received).toHaveLength(length);
      expect(await stand.taskStates()).toEqual(['waiting', 'waiting']);
      expect(stand.lags()).toEqual([lag]);
    },
  );

  it('полис не прочесть: круга нет — отказ; есть — «уже открыт», задачи за прогоном', async () => {
    stand.polisBroken = true;
    expectErr(await stand.open(), 'SERVER_INTERNAL');
    await expectNothing();
    stand.polisBroken = false;
    stand.breaks = { left: 1, when: 'before' };
    expectOk(await stand.open());
    stand.polisBroken = true;
    expect(expectOk(await stand.open())).toEqual({ opened: false });
    expect(stand.lags()).toEqual([lag, lag]);
    stand.polisBroken = false;
    await stand.settle();
    expect([...stand.tasks.keys()]).toEqual([BY_MENTOR, BY_STUDENT]);
    // Задачи на месте — и жаловаться не на что.
    stand.polisBroken = true;
    expectOk(await stand.open());
    expect(stand.lags()).toEqual([lag, lag]);
  });

  it('два открытия разом: круг один, проигравший задач не просит', async () => {
    const both = await Promise.all([stand.open(), stand.open()]);
    expect(both.filter(({ ok }) => ok)).toHaveLength(1);
    expect(stand.projects.received).toHaveLength(2);
    expect(await stand.taskStates()).toEqual(['open', 'open']);
  });

  it('повтор закрывает и задачу закончившего', async () => {
    expectOk(await stand.open());
    stand.breaks = { left: 1, when: 'before' };
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    expect([...stand.tasks.keys()]).toContain(BY_MENTOR);
    expectOk(await stand.open());
    expect([...stand.tasks.keys()]).toEqual([BY_STUDENT]);
    expect(await stand.taskStates()).toEqual(['closed', 'open']);
  });
});
