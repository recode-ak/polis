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
    expect(round?.details()).toMatchObject({ app: SCHOOL, openedAt: T0 });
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

  it('непостроенное — INPUT_VALIDATION, ничего не записано', async () => {
    const res = await stand.open({ ...openInput, expiresAt: T1 });
    expectErr(res, 'INPUT_VALIDATION');
    await expectNothing();
  });
});

describe('OpenRoundUc: обрыв', () => {
  const points = [1, 2].flatMap((left) => [
    { left, when: 'before' as const },
    { left, when: 'after' as const },
  ]);

  it.each(points)(
    'на задаче $left, $when — круг записан, повтор доводит без вторых задач',
    async (point) => {
      stand.breaks = { ...point };
      const { payload } = expectErr(await stand.open(), 'SERVICE_UNAVAILABLE');
      expect(payload).toEqual({ service: 'projects' });
      // Сделанное до обрыва отмечено, сорвавшееся — нет.
      const marked = ['open', 'open'].fill('waiting', point.left - 1);
      expect(await stand.taskStates()).toEqual(marked);

      expect(expectOk(await stand.open())).toEqual({ opened: false });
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
      expectErr(await stand.open(), 'SERVICE_UNAVAILABLE');
      const { length } = stand.projects.received;
      happen();
      expect(expectOk(await stand.open())).toEqual({ opened: false });
      expect(stand.projects.received).toHaveLength(length);
      expect(await stand.taskStates()).toEqual(['waiting', 'waiting']);
    },
  );

  it('полис не прочесть — отказ, а не «уже открыт»; следующий повтор доводит', async () => {
    stand.breaks = { left: 1, when: 'before' };
    expectErr(await stand.open(), 'SERVICE_UNAVAILABLE');
    stand.polisBroken = true;
    expectErr(await stand.open(), 'SERVER_INTERNAL');
    expect(await stand.taskStates()).toEqual(['waiting', 'waiting']);
    stand.polisBroken = false;
    expect(expectOk(await stand.open())).toEqual({ opened: false });
    expect([...stand.tasks.keys()]).toEqual([BY_MENTOR, BY_STUDENT]);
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
    expectErr(await stand.finish(BY_MENTOR, as(MENTOR)), 'SERVICE_UNAVAILABLE');
    expect([...stand.tasks.keys()]).toContain(BY_MENTOR);
    expectOk(await stand.open());
    expect([...stand.tasks.keys()]).toEqual([BY_STUDENT]);
    expect(await stand.taskStates()).toEqual(['closed', 'open']);
  });
});
