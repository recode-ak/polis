import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef } from '@polis/domain/polis/contract';
import { CoreErrors, type DomainError, type Result } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import {
  as,
  BY_MENTOR,
  BY_STUDENT,
  MENTOR,
  openInput,
  POLIS,
  QuestionnairesStand,
  ROUND,
  SCHOOL,
  T0,
  T1,
  T2,
} from '../../questionnaires.fixture';
import type { Exclusive } from './exclusive';

let stand: QuestionnairesStand;
beforeEach(() => {
  stand = new QuestionnairesStand();
});

const due = { ...openInput, expiresAt: T1 };
const notice = {
  name: 'questionnaires.round.closed',
  payload: { app: SCHOOL, roundId: ROUND, polisId: POLIS },
};
const IDLE = { processed: 0, failed: 0 };
const DONE = { processed: 1, failed: 0 };
const FAILED = { processed: 0, failed: 1 };
const stored = async () => {
  const round = await stand.roundRepo.findById(ROUND);
  if (!round) throw new Error('круга нет');
  return round.snapshot();
};
const polisReads = () =>
  stand.polis.received.filter(({ def }) => def === GetPolisUcDef).length;

describe('CloseDueRoundsJob: срок', () => {
  it('до срока — ничего; вышел — конец записан мигом срока, весть, задачи сняты', async () => {
    expectOk(await stand.open(due));
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    stand.ctx.setNow(T1 - 1);
    expect(await stand.settle()).toEqual(IDLE);

    stand.ctx.setNow(T2);
    expect(await stand.settle()).toEqual(DONE);
    expect((await stored()).closed).toEqual({ by: 'expired', at: T1 });
    expect(await stand.notices()).toEqual([notice]);
    expect(stand.outcomes).toEqual(['done', 'expired']);
    expect(stand.tasks.size).toBe(0);

    // Второй прогон не находит ничего.
    const { version } = await stored();
    expect(await stand.settle()).toEqual(IDLE);
    expect((await stored()).version).toBe(version);
    expect(await stand.notices()).toEqual([notice]);
  });

  it('просьбы подписаны приложением круга: чужую задачу «Проекты» не тронут', async () => {
    expectOk(await stand.open(due));
    const { length } = stand.projects.received;
    stand.ctx.setNow(T1);
    await stand.settle();
    const asked = stand.projects.received.slice(length);
    expect(asked.map(({ trace }) => trace.channel?.name)).toEqual([
      ...[SCHOOL, SCHOOL],
    ]);
  });

  it('«Готово» записано, задача не закрылась, срок вышел — засчитано, задача закрыта done', async () => {
    expectOk(await stand.open(due));
    stand.breaks = { left: 1, when: 'before' };
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    stand.ctx.setNow(T2);
    expect(await stand.settle()).toEqual(DONE);
    expect(stand.outcomes).toEqual(['done', 'expired']);
    const { asked } = await stored();
    expect(asked[0]?.finished?.at).toBe(T0);
  });

  it.each(['before', 'after'] as const)(
    'задача сорвалась, %s — конец и весть уже есть, доводит следующий прогон',
    async (when) => {
      expectOk(await stand.open(due));
      stand.ctx.setNow(T1);
      stand.breaks = { left: 2, when };
      expect(await stand.settle()).toEqual(FAILED);
      expect(await stand.taskStates()).toEqual(['closed', 'open']);
      expect(stand.lags()).toEqual([
        `Задачи круга ${ROUND} отстали: SERVER_INTERNAL`,
      ]);
      expect(await stand.settle()).toEqual(DONE);
      expect(await stand.taskStates()).toEqual(['closed', 'closed']);
      expect(stand.outcomes).toEqual(['expired', 'expired']);
      expect(await stand.notices()).toEqual([notice]);
    },
  );

  it('конец не записался — ни вести, ни снятых задач; следующий прогон доводит', async () => {
    expectOk(await stand.open(due));
    const stale = await stand.roundRepo.findById(ROUND);
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    stand.ctx.setNow(T1);
    const { roundRepo } = stand;
    const { findById } = roundRepo;
    // Круг тем временем изменил другой процесс.
    roundRepo.findById = async () => stale;
    expect(await stand.settle()).toEqual(FAILED);
    expect([...stand.tasks.keys()]).toEqual([BY_STUDENT]);
    expect(await stand.notices()).toEqual([]);
    roundRepo.findById = findById;
    expect(await stand.settle()).toEqual(DONE);
    expect(await stand.notices()).toEqual([notice]);
  });

  it('отметки обогнал другой процесс — прогон не удался, второй вести нет', async () => {
    expectOk(await stand.open(due));
    stand.ctx.setNow(T1);
    const { store } = stand;
    const commit = store.commit.bind(store);
    let commits = 0;
    store.commit = async (...args) => {
      commits++;
      // Конец уже записан, отметки — ещё нет.
      if (commits === 2) expect(await stand.settle()).toEqual(DONE);
      return commit(...args);
    };
    expect(await stand.settle()).toEqual(FAILED);
    expect(await stand.taskStates()).toEqual(['closed', 'closed']);
    expect(await stand.notices()).toEqual([notice]);
    expect(await stand.settle()).toEqual(IDLE);
  });

  it('каждый круг — свой захват данных; не дождался один — другие идут', async () => {
    const ids = ['a', 'b', 'c'].map((name) => testUuid(name));
    for (const roundId of ids) {
      const asked = openInput.asked.map((each) => ({
        ...{ ...each, askedId: testUuid(`${roundId}-${each.askedId}`) },
      }));
      expectOk(await stand.open({ ...due, roundId, asked }));
    }
    stand.ctx.setNow(T1);
    let taken = 0;
    const exclusive: Exclusive = async <T, E extends DomainError>(
      work: () => Promise<Result<T, E>>,
    ) => {
      taken++;
      return taken === 2
        ? CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'data' })
        : work();
    };
    const report = await stand.settle({ exclusive });
    expect(report).toEqual({ processed: 2, failed: 1 });
    expect(taken).toBe(3);
    expect(await stand.notices()).toHaveLength(2);
    expect(await stand.settle()).toEqual(DONE);
  });

  it('пока ждал данные, круг закончили — второго конца и второй вести нет', async () => {
    expectOk(await stand.open(due));
    stand.ctx.setNow(T1);
    const exclusive: Exclusive = async (work) => {
      await stand.settle();
      return work();
    };
    expect(await stand.settle({ exclusive })).toEqual(DONE);
    expect(await stand.notices()).toEqual([notice]);
    expect(stand.outcomes).toEqual(['expired', 'expired']);
  });
});

describe('CloseDueRoundsJob: недостающие задачи', () => {
  /** Круг записан, задач нет. */
  const lagging = async (input = openInput) => {
    stand.breaks = { left: 1, when: 'before' };
    expectOk(await stand.open(input));
    expect(await stand.taskStates()).toEqual(['waiting', 'waiting']);
  };

  it('открывает, со сроком круга; круг остаётся открытым', async () => {
    await lagging({ ...openInput, expiresAt: T2 });
    expect(await stand.settle()).toEqual(DONE);
    expect([...stand.tasks.keys()]).toEqual([BY_MENTOR, BY_STUDENT]);
    expect([...stand.tasks.values()][0]).toMatchObject({
      ...{ polisId: POLIS, personIds: [MENTOR], expiresAt: T2 },
    });
    expect(await stand.taskStates()).toEqual(['open', 'open']);
    expect((await stored()).closed).toBeUndefined();
    expect(await stand.notices()).toEqual([]);
    expect(await stand.settle()).toEqual(IDLE);
  });

  it('одна не открылась — прогон не удался, следующий открывает её', async () => {
    await lagging();
    stand.breaks = { left: 2, when: 'before' };
    expect(await stand.settle()).toEqual(FAILED);
    expect(await stand.taskStates()).toEqual(['open', 'waiting']);
    expect(await stand.settle()).toEqual(DONE);
    expect([...stand.tasks.keys()]).toEqual([BY_MENTOR, BY_STUDENT]);
  });

  it('срок вышел раньше — не открывает', async () => {
    await lagging(due);
    stand.ctx.setNow(T1);
    expect(await stand.settle()).toEqual(DONE);
    expect(stand.tasks.size).toBe(0);
    expect(await stand.settle()).toEqual(IDLE);
  });

  it.each([
    ['закрылся', () => (stand.polisClosed = true)],
    ['перешёл к другому', () => (stand.ownerApp = 'u7-dev')],
    ['пропал', () => (stand.polisLost = true)],
  ])(
    'полис %s — задач не просит и больше к кругу не возвращается',
    async (_name, happen) => {
      await lagging();
      const { length } = stand.projects.received;
      happen();
      expect(await stand.settle()).toEqual(DONE);
      expect(stand.projects.received).toHaveLength(length);
      expect(await stand.settle()).toEqual(IDLE);
      // Ответить можно и без задачи.
      expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    },
  );

  it('задачу открыли, а круг не узнал, и полис закрыт — с концом круга она снята', async () => {
    stand.breaks = { left: 1, when: 'after' };
    expectOk(await stand.open(due));
    expect(await stand.taskStates()).toEqual(['waiting', 'waiting']);
    expect([...stand.tasks.keys()]).toEqual([BY_MENTOR]);
    stand.polisClosed = true;
    expect(await stand.settle()).toEqual(DONE);
    expect(await stand.settle()).toEqual(IDLE);

    stand.ctx.setNow(T1);
    expect(await stand.settle()).toEqual(DONE);
    expect(stand.tasks.size).toBe(0);
    // Второй задачи и не было: «Проекты» отвечают closed: false, это не сбой.
    expect(await stand.taskStates()).toEqual(['closed', 'closed']);
    expect(await stand.settle()).toEqual(IDLE);
  });

  it('полис не прочесть — закрывает, что может, открытие ждёт следующего раза', async () => {
    stand.breaks = { left: 2, when: 'before' };
    expectOk(await stand.open());
    stand.breaks = { left: 1, when: 'before' };
    expectOk(await stand.finish(BY_MENTOR, as(MENTOR)));
    stand.polisBroken = true;
    expect(await stand.settle()).toEqual(FAILED);
    expect(await stand.taskStates()).toEqual(['closed', 'waiting']);
    expect(stand.lags()).toHaveLength(3);
    stand.polisBroken = false;
    expect(await stand.settle()).toEqual(DONE);
    expect([...stand.tasks.keys()]).toEqual([BY_STUDENT]);
  });

  it('открывать нечего — полис не читает', async () => {
    expectOk(await stand.open(due));
    const before = polisReads();
    expect(before).toBe(1);
    stand.ctx.setNow(T1);
    await stand.settle();
    expect(polisReads()).toBe(before);
  });
});
