import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import type { SessionAr } from './session.ar';
import {
  MINUTE,
  newSession,
  PERSON,
  POLIS,
  SampleFile,
  SCHOOL,
  STEP,
  said,
  T0,
  work,
} from './session.ar.fixture';

const NOW = T0 + 600 * MINUTE;
const QUIET = NOW + 15 * MINUTE;
const TEXT = { topic: 'Вход на сайт', phrase: 'Войти снова можно' };

/** Номера кусков — по порядку: `chunk-1`, `chunk-2`… */
const numbers = () => {
  let last = 0;
  return () => testUuid(`chunk-${++last}`);
};
const [ONE, TWO] = [testUuid('chunk-1'), testUuid('chunk-2')];

/** Файл принят в `at`; последний ход ещё открыт. */
const open = (file: SampleFile, at = NOW) => {
  const session = newSession();
  expectOk(session.accept(file.part(), [], at));
  return session;
};
/** Файл принят целиком: последний ход закрыла пустая часть. */
const closed = (file: SampleFile) => {
  const session = open(file);
  const { kept } = session.snapshot().files[0] as { kept: number };
  expectOk(session.accept(file.part(kept / STEP), [], QUIET));
  return session;
};
const cut = (session: SessionAr, at = QUIET, ids = numbers()) => {
  expectOk(session.cutChunks(ids, at));
  return session;
};
const chunks = (session: SessionAr) => session.snapshot().chunks;
/** Кто и какие ходы лежат в кусках. */
const lines = (session: SessionAr) =>
  chunks(session).map(({ projectId, turns }) => [
    projectId,
    turns.map((key) => key.split(':')[1]),
  ]);

const two = new SampleFile([
  said(0, 'почини вход'),
  work(1, 'polis', ['починил']),
  said(5, 'теперь меню'),
  work(6, 'school', ['поправил']),
  said(10, 'и тесты'),
  work(11, 'polis', ['дописал']),
]);

describe('SessionAr.cutChunks: когда', () => {
  it('затихло 15 минут — по куску на проект; раньше — ничего', () => {
    const session = closed(two);
    expect(session.nextParseAt()).toBe(QUIET);
    cut(session, QUIET - 1);
    expect(chunks(session)).toEqual([]);

    cut(session);
    expect(lines(session)).toEqual([
      [POLIS, ['l0', 'l4']],
      [SCHOOL, ['l2']],
    ]);
    expect(chunks(session).map(({ uuid }) => uuid)).toEqual([ONE, TWO]);
  });

  it('последний ход не принят — ждём ещё 15 минут, потом режем без него', () => {
    const session = open(two);
    expect(session.nextParseAt()).toBe(NOW + 30 * MINUTE);
    cut(session, NOW + 30 * MINUTE - 1);
    expect(chunks(session)).toEqual([]);
    cut(session, NOW + 30 * MINUTE);
    expect(lines(session)).toEqual([
      [POLIS, ['l0']],
      [SCHOOL, ['l2']],
    ]);
  });

  it('тишина — у всей сессии: другой её файл ещё растёт', () => {
    const session = closed(two);
    const other = new SampleFile([work(20, 'polis')]);
    expectOk(session.accept(other.part(0, 1, 'other.jsonl'), [], QUIET));
    cut(session);
    expect(chunks(session)).toEqual([]);
    expect(session.nextParseAt()).toBe(QUIET + 30 * MINUTE);
  });

  it('второй раз — только новое; нового нет — версия прежняя', () => {
    const ids = numbers();
    const session = cut(open(two), NOW + 30 * MINUTE, ids);
    const { version } = session;
    cut(session, NOW + 31 * MINUTE, ids);
    expect(session.version).toBe(version);

    const later = NOW + 40 * MINUTE;
    expectOk(session.accept(two.part(4), [], later));
    cut(session, later, ids);
    expect(lines(session).slice(2)).toEqual([[POLIS, ['l4']]]);
  });

  it('дольше четырёх часов — режем, не дожидаясь тишины, и только этот проект', () => {
    const long = (minutes: number) =>
      open(
        new SampleFile([
          said(0),
          work(1, 'polis'),
          said(2),
          work(3, 'school'),
          said(minutes - 1),
          { ...work(0, 'polis'), at: T0 + minutes * MINUTE },
          said(minutes + 1),
        ]),
      );
    const edge = long(240);
    cut(edge, NOW);
    expect(chunks(edge)).toEqual([]);

    const over = long(241);
    expect(over.nextParseAt()).toBeLessThanOrEqual(NOW);
    cut(over, NOW);
    expect(lines(over)).toEqual([[POLIS, ['l0', 'l4']]]);
    expect(over.nextParseAt()).toBe(0);
  });

  it('ходов проектов нет — и делать с сессией нечего', () => {
    const alien = closed(new SampleFile([said(0), work(1, 'alien')]));
    expect(alien.nextParseAt()).toBeUndefined();
    cut(alien);
    expect(chunks(alien)).toEqual([]);
  });

  it('файлов проекта не касались — кусок сразу разобран, без текста', () => {
    const session = cut(closed(new SampleFile([said(0), said(1)])));
    expect(session.waiting(QUIET)).toEqual([]);
    expect(session.nextParseAt()).toBeUndefined();
    const [chunk] = session.unrecorded();
    expect(chunk).toMatchObject({ workId: ONE, parsedAt: QUIET });
    expect(chunk?.text).toBeUndefined();
  });
});

describe('SessionAr: разбор куска', () => {
  it('ждёт — пока не разобран; слова — его проекта и его ходов', () => {
    const session = cut(closed(two));
    expect(session.waiting(QUIET)).toEqual([ONE, TWO]);
    expect(session.nextParseAt()).toBe(0);
    const talk = session.talkOf(TWO);
    expect(talk?.projectId).toBe(SCHOOL);
    const text = talk?.text({ name: 'Школа', result: 'Сайт' });
    expect(text).toContain('поправил');
    expect(text).not.toMatch(/почини|дописал/);
    expect(session.talkOf(testUuid('нет'))).toBeUndefined();
  });

  it('не вышло — пауза растёт вдвое и не длиннее часа', () => {
    const session = cut(closed(two));
    let at = QUIET;
    const pauses: number[] = [];
    for (let i = 0; i < 8; i++) {
      expectOk(session.postponed(ONE, at));
      const next = chunks(session)[0]?.retry?.at ?? 0;
      pauses.push((next - at) / MINUTE);
      expect(session.waiting(next - 1)).toEqual([TWO]);
      expect(session.waiting(next)).toEqual([ONE, TWO]);
      at = next;
    }
    expect(pauses).toEqual([1, 2, 4, 8, 16, 32, 60, 60]);
    expectOk(session.parsed(TWO, TEXT, 'модель', at));
    expect(session.nextParseAt()).toBe(at);
  });

  it('разобран — больше не ждёт; второй ответ и поздний отказ ничего не меняют', () => {
    const session = cut(closed(two));
    expectOk(session.postponed(ONE, QUIET));
    expectOk(session.parsed(ONE, TEXT, 'модель', QUIET + 1));
    expect(session.waiting(NOW * 2)).toEqual([TWO]);
    const before = session.snapshot();
    const other = { topic: 'Другое', phrase: 'Другое' };
    expectOk(session.parsed(ONE, other, 'вторая', QUIET + 2));
    expectOk(session.postponed(ONE, QUIET + 2));
    expect(session.snapshot()).toEqual(before);
    expect(before.chunks[0]?.retry).toBeUndefined();
  });

  it('куска нет — отказ с его номером', () => {
    const session = cut(closed(two));
    const workId = testUuid('нет');
    for (const res of [
      session.parsed(workId, TEXT, 'модель', QUIET),
      session.postponed(workId, QUIET),
      session.recorded(workId, QUIET),
    ]) {
      const { payload } = expectErr(res, 'SESSION_CHUNK_NOT_FOUND');
      expect(payload).toEqual({ workId });
    }
  });
});

describe('SessionAr: для «Труда»', () => {
  it('разобранное — с ходами, временем и вырезанным, но без слов сессии', () => {
    const session = cut(
      closed(
        new SampleFile([
          said(0, 'вход, PASSWORD=hunter', { source: 'channel' }),
          work(1, 'polis', ['PASSWORD=hunter']),
          said(5, 'меню'),
          work(6, 'school'),
          work(30, 'polis', [`ghp_${'a1B2'.repeat(9)}`, 'PASSWORD=hunter']),
        ]),
      ),
    );
    expect(session.unrecorded()).toEqual([]);
    expectOk(session.parsed(ONE, TEXT, 'модель', QUIET + 1));
    expect(session.unrecorded()).toEqual([
      {
        sessionId: session.uuid,
        workId: ONE,
        personId: PERSON,
        projectId: POLIS,
        agent: 'claude-code',
        turns: [
          {
            startedAt: T0,
            endedAt: T0 + MINUTE,
            nextReplyAt: T0 + 5 * MINUTE,
            reply: 'channel',
          },
          { startedAt: T0 + 30 * MINUTE, endedAt: T0 + 30 * MINUTE },
        ],
        text: TEXT,
        parsedAt: QUIET + 1,
        model: 'модель',
        cut: [
          { what: 'password', count: 3 },
          { what: 'token', count: 1 },
        ],
      },
    ]);
  });

  it('записан — больше не отдаётся; второй раз — без перемен', () => {
    const session = cut(closed(two));
    for (const id of [ONE, TWO]) {
      expectOk(session.parsed(id, TEXT, 'модель', QUIET));
    }
    expectOk(session.recorded(ONE, QUIET + 1));
    expect(session.unrecorded().map(({ workId }) => workId)).toEqual([TWO]);
    const { version } = session;
    expectOk(session.recorded(ONE, QUIET + 2));
    expect(session.version).toBe(version);
  });
});
