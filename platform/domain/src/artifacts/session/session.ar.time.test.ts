import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import type { SessionAr } from './session.ar';
import {
  MINUTE,
  newSession,
  POLIS,
  SampleFile,
  SCHOOL,
  STEP,
  said,
  T0,
  work,
} from './session.ar.fixture';

// Время, которое сессия отдаёт «Труду»: какая реплика единственная, когда
// пришла следующая и что поправилось после записи.

const QUIET = 15 * MINUTE;
const NOW = T0 + 600 * MINUTE;
const TEXT = { topic: 'Вход', phrase: 'Войти можно' };

let last = 0;
const newId = () => testUuid(`chunk-${++last}`);
const at = (minute: number) => T0 + minute * MINUTE;

/** Подаёт строки файла до `to` от места, где он записан. */
const send = (
  session: SessionAr,
  file: SampleFile,
  now: number,
  to?: number,
) => {
  const from = (session.snapshot().files[0]?.kept ?? 0) / STEP;
  return expectOk(session.accept(file.part(from, to), [], now));
};
/** Подаёт, закрывает последний ход тишиной, режет и разбирает. */
const settle = (
  session: SessionAr,
  file: SampleFile,
  now: number,
  to?: number,
) => {
  send(session, file, now, to);
  send(session, file, now + QUIET, to);
  expectOk(session.cutChunks(newId, now + QUIET));
  for (const id of session.waiting(now + QUIET)) {
    expectOk(session.parsed(id, TEXT, 'm', now + QUIET));
  }
};
/** «Труд» забрал всё и подтвердил. */
const record = (session: SessionAr) => {
  const works = session.unrecorded();
  for (const { workId } of works) expectOk(session.recorded(workId, NOW));
  return works;
};
const settled = (file: SampleFile) => {
  const session = newSession();
  settle(session, file, NOW);
  return session;
};
type Works = ReturnType<SessionAr['unrecorded']>;
/** Ходы с репликой: минута начала и единственная ли она. */
const only = (works: Works) =>
  works
    .flatMap(({ turns }) => turns)
    .filter(({ reply }) => reply)
    .map(({ startedAt, onlyReply }) => [
      (startedAt - T0) / MINUTE,
      onlyReply ?? false,
    ]);

describe('SessionAr: единственная реплика', () => {
  it('одна на сессию — помечена; есть вторая в любом проекте polis — ни одна', () => {
    const one = [said(0), work(1, 'polis')];
    expect(only(settled(new SampleFile(one)).unrecorded())).toEqual([
      [0, true],
    ]);
    const two = new SampleFile([...one, said(60), work(61, 'school')]);
    expect(only(settled(two).unrecorded())).toEqual([
      [0, false],
      [60, false],
    ]);
  });

  it('вторая — вне проектов, до или после: считается, а слов и времени её нет', () => {
    const ours = [said(60, 'наше'), work(61, 'polis')];
    for (const alien of [
      [said(2, 'тайна'), work(3, 'alien')],
      [said(120, 'тайна'), work(121, 'alien')],
    ]) {
      const rows = [...ours, ...alien].toSorted((a, b) => a.at - b.at);
      const session = settled(new SampleFile(rows, '/w/alien'));
      expect(only(session.unrecorded())).toEqual([[60, false]]);
      const state = JSON.stringify(session.snapshot());
      expect(state).not.toContain('тайна');
      expect(state).not.toContain(String(alien[0]?.at));
    }
  });

  it('работа агента вне проектов — не реплика', () => {
    const session = settled(
      new SampleFile([said(0), work(1, 'polis'), work(60, 'alien')]),
    );
    expect(only(session.unrecorded())).toEqual([[0, true]]);
  });

  it('вторая ещё не принята, но уже пришла — первая засчитана', () => {
    const file = new SampleFile([said(0), work(1, 'polis'), said(5)]);
    const session = newSession();
    send(session, file, NOW);
    expectOk(session.cutChunks(newId, NOW + 2 * QUIET));
    for (const id of session.waiting(NOW + 2 * QUIET)) {
      expectOk(session.parsed(id, TEXT, 'm', NOW));
    }
    expect(only(session.unrecorded())).toEqual([[0, false]]);
  });

  it('агент начал раньше человека: реплика кончила его ход, но она одна', () => {
    const session = settled(
      new SampleFile([work(0, 'polis'), said(5), work(6, 'polis')]),
    );
    expect(only(session.unrecorded())).toEqual([[5, true]]);
  });

  it('прежние реплики — в разговоре, чьей копией сессия началась', () => {
    const origin = newSession('origin');
    const file = new SampleFile([
      said(0),
      work(1, 'polis'),
      said(60),
      work(61, 'polis'),
    ]);
    expectOk(origin.accept(file.part(0, 3), [], NOW));
    const copy = newSession('copy');
    expectOk(copy.accept(file.part(), [origin], NOW));
    expectOk(copy.accept(file.part(2), [origin], NOW + QUIET));
    expectOk(copy.cutChunks(newId, NOW + QUIET));
    for (const id of copy.waiting(NOW + QUIET)) {
      expectOk(copy.parsed(id, TEXT, 'm', NOW));
    }
    expect(only(copy.unrecorded())).toEqual([[60, false]]);
  });
});

describe('SessionAr: поправка времени после записи', () => {
  const first = [said(0), work(1, 'polis')];

  it('пришла вторая реплика, другого проекта, — первая отдаётся ещё раз, со своим номером', () => {
    const file = new SampleFile([
      ...first,
      said(60),
      work(61, 'school'),
      said(120),
      work(121, 'polis'),
    ]);
    const session = newSession();
    settle(session, file, NOW, 2);
    const [before] = record(session);
    expect(before?.turns[0]?.onlyReply).toBe(true);

    settle(session, file, NOW + 100 * MINUTE, 4);
    const again = record(session);
    expect(again.map(({ projectId }) => projectId)).toEqual([POLIS, SCHOOL]);
    expect(again[0]).toEqual({
      ...before,
      turns: [{ startedAt: at(0), endedAt: at(1), reply: 'human' }],
    } as never);

    settle(session, file, NOW + 200 * MINUTE);
    expect(record(session).map(({ turns }) => turns[0]?.startedAt)).toEqual([
      at(120),
    ]);
  });

  it('тишина закрыла ход, а следующая реплика была раньше 15 минут — время поправлено', () => {
    const next = (minute: number, dir: 'alien' | 'polis') => {
      const file = new SampleFile([
        said(-60),
        work(-59, 'polis'),
        ...first,
        said(minute),
        work(minute, dir),
      ]);
      const session = newSession();
      settle(session, file, NOW, 4);
      record(session);
      settle(session, file, NOW + 100 * MINUTE);
      return session
        .unrecorded()
        .flatMap(({ turns }) => turns)
        .filter(({ startedAt }) => startedAt <= at(0))
        .map(({ nextReplyAt }) => nextReplyAt);
    };
    expect(next(10, 'polis')).toEqual([undefined, at(10)]);
    expect(next(10, 'alien')).toEqual([undefined, at(10)]);
    expect(next(15, 'polis')).toEqual([]);
  });

  it('пришло то, что времени не меняет, — записанное не отдаётся ещё раз', () => {
    const rest = [work(40, 'polis'), said(50), work(51, 'polis')];
    const file = new SampleFile([...first, ...rest]);
    const session = newSession();
    settle(session, file, NOW, 2);
    record(session);
    // Агент работает дальше: реплика всё ещё одна.
    settle(session, file, NOW + 100 * MINUTE, 3);
    expect(record(session).map(({ turns }) => turns[0]?.startedAt)).toEqual([
      at(40),
    ]);
    // Реплика пришла вслед за ходом агента: у него часа человека нет.
    settle(session, file, NOW + 200 * MINUTE);
    expect(
      session.unrecorded().map(({ turns }) => turns[0]?.startedAt),
    ).toEqual([at(0), at(50)]);
  });

  it('реплика из другого файла, сказанная раньше, час не кончает', () => {
    const session = settled(new SampleFile(first));
    record(session);
    const older = new SampleFile([said(-5), work(-4, 'polis'), said(-3)]);
    expectOk(session.accept(older.part(0, 3, 'other.jsonl'), [], NOW));
    const [again] = session.unrecorded();
    expect(again?.turns).toEqual([
      { startedAt: at(0), endedAt: at(1), reply: 'human' },
    ] as never);
  });

  it('сессия целиком и по одному ходу — время у «Труда» одно', () => {
    const rows = [
      said(0),
      work(1, 'polis'),
      said(6, 'сделай', { source: 'channel' }),
      work(9, 'alien'),
      said(12),
      work(14, 'school'),
      work(40, 'school'),
      said(44),
      work(50, 'polis'),
      work(80, 'polis'),
      said(81),
      work(83, 'alien'),
    ];
    const file = new SampleFile(rows);
    /** Часы человека по ходам, как их прочтёт «Труд». */
    const hours = (works: Works) =>
      works
        .flatMap(({ projectId, turns }) =>
          turns.map(({ startedAt, endedAt, nextReplyAt, ...turn }) => ({
            projectId,
            startedAt,
            endedAt,
            human:
              turn.reply && !turn.onlyReply
                ? Math.min(nextReplyAt ?? at(999), startedAt + QUIET)
                : undefined,
          })),
        )
        .toSorted((a, b) => a.startedAt - b.startedAt);
    const whole = hours(settled(file).unrecorded());
    expect(whole).toHaveLength(5);

    const session = newSession();
    const labor = new Map<string, Works[number]>();
    for (const [i, to] of [2, 4, 6, 7, 9, 10, 12].entries()) {
      settle(session, file, NOW + i * 60 * MINUTE, to);
      for (const one of record(session)) labor.set(one.workId, one);
    }
    expect(hours([...labor.values()])).toEqual(whole);
  });
});

describe('SessionAr: стереть слова куска', () => {
  const file = new SampleFile([
    said(0, 'тайна'),
    work(1, 'polis', ['тайный ответ']),
    said(5, 'меню'),
    work(6, 'school', ['поправил']),
    said(8, 'PASSWORD=hunter', { source: 'channel' }),
    work(9, 'polis', ['ещё тайна']),
  ]);
  const chunkOf = (session: SessionAr, project: string) =>
    session.snapshot().chunks.find(({ projectId }) => projectId === project)
      ?.uuid as string;

  it('слов нет ни у ходов, ни у разбора; время, источник и счёт вырезанного целы', () => {
    const session = settled(file);
    const before = session.unrecorded();
    expectOk(session.erased(chunkOf(session, POLIS), NOW + 1));
    const state = JSON.stringify(session.snapshot());
    expect(state).not.toMatch(/тайна|тайный|вырезано/i);
    expect(state).toContain('поправил');
    const strip = ({ text: _, ...rest }: Works[number]) => rest;
    expect(session.unrecorded().map(strip)).toEqual(before.map(strip));
    expect(session.unrecorded().map(({ text }) => text)).toEqual([
      undefined,
      TEXT,
    ]);
    expect(session.told().map(({ projectId }) => projectId)).toEqual([SCHOOL]);
  });

  it('слова — только в реплике, только в ответе или только в разборе: стираются все', () => {
    for (const row of [
      said(0, 'тайна'),
      work(0, undefined, ['тайна']),
      work(0, 'polis'),
    ]) {
      const session = settled(new SampleFile([row]));
      const { version } = session;
      expectOk(session.erased(chunkOf(session, POLIS), NOW));
      expect(session.version).toBe(version + 1);
      const [chunk] = session.unrecorded();
      expect(chunk?.text).toBeUndefined();
      expect(JSON.stringify(session.snapshot())).not.toContain('тайна');
    }
  });

  it('второй раз — без перемен; куска нет — отказ с его номером', () => {
    const session = settled(file);
    const id = chunkOf(session, POLIS);
    expectOk(session.erased(id, NOW));
    const { version } = session;
    expectOk(session.erased(id, NOW + 1));
    expect(session.version).toBe(version);
    const workId = testUuid('нет');
    const res = session.erased(workId, NOW);
    const { payload } = expectErr(res, 'SESSION_CHUNK_NOT_FOUND');
    expect(payload).toEqual({ workId });
  });

  it('стёртая реплика остаётся репликой: счёт единственной не меняется', () => {
    const session = settled(file);
    expectOk(session.erased(chunkOf(session, POLIS), NOW));
    expect(only(session.unrecorded()).map(([, one]) => one)).toEqual([
      false,
      false,
      false,
    ]);
  });
});
