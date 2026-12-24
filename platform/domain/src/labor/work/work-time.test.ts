import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import type { WorkAr } from './work.ar';
import { at, HOUR, MINUTE, OLEG, said, turn, work } from './work.ar.fixture';
import { type Period, WorkTime } from './work-time';

const other = { projectId: testUuid('other') };

/** Время записей — в минутах. */
const minutes = (
  works: readonly WorkAr[],
  elsewhere: readonly WorkAr[] = [],
  period: Period = {},
) => {
  const { replies, ...time } = new WorkTime(works, elsewhere, period).measure();
  const [human, remote, shared, agents] = [
    time.human,
    time.remote,
    time.shared,
    time.agents,
  ].map((ms) => ms / MINUTE);
  return { human, replies, remote, shared, agents };
};
const none = { human: 0, replies: 0, remote: 0, shared: 0, agents: 0 };

describe('WorkTime: человек', () => {
  it('реплики в 10:00, 10:25 и 10:50, агент каждый раз работал 3 минуты — 45 минут', () => {
    const day = work('a', [said(0, 3), said(25, 28), said(50, 53)]);
    expect(minutes([day])).toEqual({ ...none, human: 45, replies: 3 });
  });

  it('следующая реплика раньше 15 минут кончает час, ровно в 15 и позже — нет', () => {
    const next = (minute: number) =>
      minutes([work('a', [said(0, 3, { next: minute })])]).human;
    expect([next(6), next(15), next(18)]).toEqual([6, 15, 15]);
  });

  it('единственная реплика сессии времени не даёт: всё — агента', () => {
    const lone = work('a', [said(0, 40, { onlyReply: true })]);
    expect(minutes([lone])).toEqual({ ...none, agents: 40 });
  });

  it('две сессии разом часов не удваивают; реплики — все', () => {
    const one = work('a', [said(0, 3)]);
    const two = work('b', [said(10, 12)]);
    expect(minutes([one, two])).toEqual({ ...none, human: 25, replies: 2 });
  });

  it('два человека в одно время — время обоих', () => {
    const [ann, oleg] = [
      work('a', [said(0, 3)]),
      work('b', [said(0, 20)], { personId: OLEG }),
    ];
    expect(minutes([ann, oleg])).toEqual({
      ...none,
      human: 30,
      replies: 2,
      agents: 5,
    });
  });

  it('через канал — удалённо, и только его время', () => {
    const day = work('a', [
      said(0, 3, { next: 10 }),
      said(10, 12, { reply: 'channel', next: 14 }),
      said(14, 15),
    ]);
    expect(minutes([day])).toEqual({
      ...none,
      human: 29,
      replies: 3,
      remote: 4,
    });
  });
});

describe('WorkTime: агенты', () => {
  it('три агента ночью по 8 часов — 8 часов, а не 24', () => {
    const night = ['a', 'b', 'c'].map((name) => work(name, [turn(0, 480)]));
    expect(minutes(night)).toEqual({ ...none, agents: (8 * HOUR) / MINUTE });
  });

  it('пока в проекте есть человек, время — его', () => {
    const [mine, alone] = [work('a', [said(0, 60)]), work('b', [turn(10, 90)])];
    expect(minutes([mine, alone])).toEqual({
      ...none,
      human: 15,
      replies: 1,
      agents: 75,
    });
  });
});

describe('WorkTime: два проекта', () => {
  it('общее время целиком у обоих и у обоих названо', () => {
    const mine = work('a', [said(0, 3)]);
    const theirs = work('b', [said(5, 6)], other);
    expect(minutes([mine], [theirs])).toMatchObject({ human: 15, shared: 10 });
    expect(minutes([theirs], [mine])).toMatchObject({ human: 15, shared: 10 });
  });

  it('скрытая запись другого проекта — тоже общее время', () => {
    const mine = work('a', [said(0, 3)]);
    const secret = work('b', [said(5, 6)], other);
    expectOk(secret.hide(at(30)));
    expect(minutes([mine], [secret]).shared).toBe(10);
  });

  it('чужое время, работа агента и единственная реплика — не общее', () => {
    const mine = work('a', [said(0, 3)]);
    const alien = [
      work('b', [said(0, 3)], { ...other, personId: OLEG }),
      work('c', [turn(0, 9)], other),
      work('d', [said(0, 9, { onlyReply: true })], other),
    ];
    expect(minutes([mine], alien).shared).toBe(0);
  });
});

describe('WorkTime: промежуток', () => {
  it('время — та часть, что в него попала; реплика — в своём', () => {
    const day = work('a', [said(0, 60, { reply: 'channel' })]);
    const same = work('b', [said(0, 1)], other);
    const cut = (from: number, to: number) =>
      minutes([day], [same], { from: at(from), to: at(to) });
    expect(cut(0, 10)).toEqual({
      human: 10,
      replies: 1,
      remote: 10,
      shared: 10,
      agents: 0,
    });
    expect(cut(10, 40)).toEqual({
      human: 5,
      replies: 0,
      remote: 5,
      shared: 5,
      agents: 25,
    });
    expect(minutes([day], [], { from: at(-5), to: at(0) })).toEqual(none);
  });
});
