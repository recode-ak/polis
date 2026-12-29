import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import { liveWork } from './live-work';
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

const NOW = T0 + 600 * MINUTE;
const QUIET = 15 * MINUTE;
const at = (minute: number) => T0 + minute * MINUTE;

const open = (file: SampleFile, now = NOW, session = newSession()) => {
  expectOk(session.accept(file.part(), [], now));
  return session;
};
const closed = (file: SampleFile, name = 's-1') => {
  const session = open(file, NOW, newSession(name));
  const { kept } = session.snapshot().files[0] as { kept: number };
  expectOk(session.accept(file.part(kept / STEP), [], NOW + QUIET));
  return session;
};
const recorded = (session: SessionAr) => {
  let last = 0;
  expectOk(session.cutChunks(() => testUuid(`c-${++last}`), NOW + QUIET));
  for (const id of session.waiting(NOW + QUIET)) {
    const text = { topic: 'Вход', phrase: 'Войти можно' };
    expectOk(session.parsed(id, text, 'm', NOW + QUIET));
  }
  for (const { workId } of session.unrecorded()) {
    expectOk(session.recorded(workId, NOW + QUIET));
  }
  return session;
};
const ask = (sessions: readonly SessionAr[], now = NOW, ...named: string[]) =>
  liveWork(sessions, named.length > 0 ? named : [POLIS], now);
const nothing = { running: false };

describe('liveWork: незаконченный ход', () => {
  it('первый — у проекта каталога запуска, пока ход не принят', () => {
    const file = new SampleFile([said(0), work(1, 'school')]);
    const running = { running: true, movedAt: NOW };
    expect(ask([open(file)])).toEqual(running);
    expect(ask([open(file)], NOW, SCHOOL)).toEqual(nothing);
    const alien = new SampleFile([said(0), work(1, 'polis')], '/w/alien');
    expect(ask([open(alien)])).toEqual(nothing);
    // Ход принят: он был о другом проекте, у этого движения не остаётся.
    expect(ask([closed(file)], NOW + QUIET)).toEqual(nothing);
  });

  it('сессию открыли и ничего не сказали — работы нет', () => {
    expect(ask([open(new SampleFile(['broken']))])).toEqual(nothing);
  });

  it('следующий — у проекта предыдущего хода; предыдущий был вне polis — ничей', () => {
    const file = (dir: 'polis' | 'alien') =>
      new SampleFile([
        said(0),
        work(1, 'polis'),
        said(2),
        work(3, dir),
        said(9),
      ]);
    expect(ask([open(file('polis'))])).toEqual({
      running: true,
      movedAt: NOW,
      waiting: { sessions: 1, since: at(0) },
    });
    expect(ask([open(file('alien'))])).toEqual({
      running: false,
      movedAt: at(1),
      waiting: { sessions: 1, since: at(0) },
    });
  });

  it('идёт — движение не старше 15 минут', () => {
    const session = open(new SampleFile([said(0)]));
    expect(ask([session], NOW + QUIET).running).toBe(true);
    expect(ask([session], NOW + QUIET + 1).running).toBe(false);
  });
});

describe('liveWork: ждёт разбора', () => {
  const file = new SampleFile([said(5), work(7, 'polis'), work(30, 'polis')]);

  it('принята, но не записана — ждёт с начала самой ранней; записана — нет', () => {
    const later = new SampleFile([said(8), work(40, 'polis')]);
    const sessions = [closed(later, 's-2'), closed(file)];
    expect(ask(sessions, NOW + QUIET)).toEqual({
      running: false,
      movedAt: at(40),
      waiting: { sessions: 2, since: at(5) },
    });
    expect(ask([recorded(closed(file))], NOW + QUIET)).toEqual(nothing);
    expect(ask([])).toEqual(nothing);
  });

  it('у каждого проекта своё', () => {
    const both = closed(
      new SampleFile([said(0), work(1, 'polis'), said(3), work(4, 'school')]),
    );
    expect(ask([both], NOW + QUIET, SCHOOL).waiting).toEqual({
      sessions: 1,
      since: at(3),
    });
    expect(both.inFlight().map(({ projectId }) => projectId)).toEqual([
      POLIS,
      SCHOOL,
    ]);
    // Спросили об обоих разом: сессия одна, ждёт с самой ранней работы.
    expect(ask([both], NOW + QUIET, SCHOOL, POLIS)).toEqual({
      running: false,
      movedAt: at(4),
      waiting: { sessions: 1, since: at(0) },
    });
  });
});
