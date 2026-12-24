import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import type { SessionAr } from './session.ar';
import {
  FILE,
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
import type { OpenTurn } from './session-part';

// Незаконченный ход между частями файла: сервер его помнит, и клиент шлёт
// только новое.

const NOW = T0 + 600 * MINUTE;
const LATER = NOW + 15 * MINUTE;
const TOKEN = `ghp_${'a1B2'.repeat(9)}`;

/** Сервер, который помнит незаконченный ход одного файла. */
class Server {
  readonly session: SessionAr = newSession();
  open: OpenTurn | undefined;
  /** Сколько строк прислали всего. */
  sent = 0;

  constructor(private readonly file: SampleFile) {}

  /** Строки с `from` по `to`; `from` не назван — откуда сказал сервер. */
  send(to: number, at = NOW, from = this.next) {
    const part = this.file.part(from, to, FILE, this.open);
    const res = expectOk(this.session.accept(part, [this.session], at));
    this.open = part.rest(res.kept);
    this.sent += to - from;
    this.next = res.next / STEP;
    return res;
  }

  next = 0;

  restart() {
    this.open = undefined;
  }

  get turns() {
    return this.session.snapshot().turns;
  }

  get mark() {
    return this.session.snapshot().files[0];
  }
}

/** Весь файл одной частью, хвост закрыт тишиной. */
const whole = (file: SampleFile, count: number) => {
  const server = new Server(file);
  const first = server.send(count);
  const last = server.send(count, LATER);
  return { server, broken: first.dropped.broken + last.dropped.broken };
};

describe('незаконченный ход: части', () => {
  const rows = [
    said(0, `вот ${TOKEN}`),
    work(1, 'polis', ['раз', `и ${TOKEN}`]),
    'broken',
    work(3, undefined, ['два', 'PASSWORD=hunter']),
    work(4, 'school', [], 'read'),
    said(5, 'дальше'),
    'broken',
    work(6, 'school', ['три']),
    work(30, undefined, ['после паузы', `опять ${TOKEN}`]),
    'broken',
  ] as const;
  const file = new SampleFile(rows);

  it('построчно и целиком — одни ходы, а каждая строка послана один раз', () => {
    const { server: one, broken } = whole(file, rows.length);
    const many = new Server(file);
    let missed = 0;
    for (let to = 1; to <= rows.length; to++) {
      missed += many.send(to).dropped.broken;
    }
    missed += many.send(rows.length, LATER).dropped.broken;

    expect(many.turns).toEqual(one.turns);
    expect(many.turns.map((t) => [t.line, t.projectId, t.answers])).toEqual([
      [
        'l0',
        POLIS,
        ['раз', 'и [вырезано: токен]', 'два', 'PASSWORD=[вырезано: пароль]'],
      ],
      ['l5', SCHOOL, ['три']],
      ['l8', SCHOOL, ['после паузы', 'опять [вырезано: токен]']],
    ]);
    expect([missed, broken]).toEqual([3, 3]);
    expect(many.sent).toBe(rows.length);
    expect(many.mark).toEqual(one.mark as never);
  });

  it('в памяти слова уже чистые, а вырезанное сложено по частям', () => {
    const server = new Server(file);
    server.send(2);
    expect(JSON.stringify(server.open)).toContain('вырезано: токен');
    expect(JSON.stringify(server.open)).not.toContain(TOKEN);
    server.send(4);
    expect(JSON.stringify(server.open)).not.toContain('hunter');
    const res = server.send(6);
    expect(res.cut).toEqual([
      { what: 'token', count: 2 },
      { what: 'password', count: 1 },
    ]);
  });

  it('kept — на начале хода, next — в конце принятого; больше помнить нечего — всё принято', () => {
    const server = new Server(file);
    expect(server.send(2)).toMatchObject({ kept: 0, next: 2 * STEP });
    expect(server.send(7)).toMatchObject({ kept: 5 * STEP, next: 7 * STEP });
    expect(server.send(7, LATER)).toMatchObject({
      kept: 7 * STEP,
      next: 7 * STEP,
    });
    expect(server.open).toBeUndefined();
  });
});

describe('незаконченный ход: тишина', () => {
  const file = new SampleFile([said(0), work(1, 'polis', ['раз'])]);

  it('пустые части тишину не прерывают: ровно через 15 минут ход закрыт', () => {
    const server = new Server(file);
    server.send(2);
    const { version } = server.session;
    for (const minute of [5, 10]) {
      expect(server.send(2, NOW + minute * MINUTE).kept).toBe(0);
    }
    expect(server.send(2, LATER - 1).kept).toBe(0);
    expect(server.session.version).toBe(version);
    expect(server.mark?.seen).toEqual({ to: 2 * STEP, at: NOW });

    expect(server.send(2, LATER)).toMatchObject({
      kept: 2 * STEP,
      turns: [{ projectId: POLIS, count: 1 }],
    });
    expect(server.mark?.seen).toEqual({ to: 2 * STEP, at: NOW });
  });

  it('новая строка видна сразу, хоть ход и не кончен, и начинает тишину заново', () => {
    const server = new Server(file);
    server.send(1);
    server.send(2, NOW + 14 * MINUTE);
    expect(server.mark).toEqual({
      file: FILE,
      kept: 0,
      seen: { to: 2 * STEP, at: NOW + 14 * MINUTE },
      projectId: POLIS,
    });
    expect(server.send(2, LATER).kept).toBe(0);
  });
});

describe('незаконченный ход: память потеряна', () => {
  const rows = [
    said(0),
    work(1, 'polis', ['раз']),
    said(2),
    work(3, 'polis', ['два']),
    work(4, undefined, ['три']),
    work(5, undefined, ['четыре']),
  ];
  const file = new SampleFile(rows);

  it('отказ возвращает к kept; пока не дослано прежнее, ход не закрыт, итог тот же', () => {
    const server = new Server(file);
    server.send(5);
    server.restart();
    const lost = file.part(5, 6, FILE, server.open);
    const refused = server.session.accept(lost, [], LATER);
    expect(expectErr(refused, 'SESSION_WRONG_FROM').payload).toEqual({
      kept: 2 * STEP,
      next: 2 * STEP,
    });

    // Прежние строки — не движение, но и не весь файл.
    expect(server.send(4, LATER, 2)).toMatchObject({
      kept: 2 * STEP,
      next: 4 * STEP,
      turns: [],
    });
    expect(server.mark?.seen).toEqual({ to: 5 * STEP, at: NOW });
    server.send(6, LATER);
    expect(server.mark?.seen).toEqual({ to: 6 * STEP, at: LATER });
    server.send(6, LATER + 15 * MINUTE);
    expect(server.turns).toEqual(whole(file, rows.length).server.turns);
  });

  it('прислано не с того места — отказ называет, докуда сервер помнит', () => {
    const server = new Server(file);
    server.send(4);
    const wrong = file.part(5, 6, FILE, server.open);
    const refused = server.session.accept(wrong, [], NOW);
    expect(expectErr(refused, 'SESSION_WRONG_FROM').payload).toEqual({
      kept: 2 * STEP,
      next: 4 * STEP,
    });
  });

  it('память о ходе с другого места не в счёт: верно то, что записано', () => {
    const server = new Server(file);
    server.send(2);
    const stale = server.open;
    server.send(4);
    const part = file.part(2, 6, FILE, stale);
    expect(part.start).toBe(0);
    const refused = server.session.accept(part, [], NOW);
    expect(expectErr(refused, 'SESSION_WRONG_FROM').payload).toEqual({
      kept: 2 * STEP,
      next: 2 * STEP,
    });
  });

  it('приём сорвался на полпути — память прежняя: повтор не удвоил ни ответов, ни веса файлов', () => {
    const torn = new SampleFile([
      said(0),
      work(1, 'polis', ['правил']),
      work(2, 'school', ['читал'], 'read'),
      work(3, 'school', ['дочитал'], 'read'),
    ]);
    const server = new Server(torn);
    server.send(2);
    torn.part(2, 4, FILE, server.open);
    server.send(4);
    server.send(4, LATER);
    expect(server.turns).toMatchObject([
      { projectId: POLIS, answers: ['правил', 'читал', 'дочитал'] },
    ]);
  });

  it('прислано с kept, а сервер ход помнит — читает заново, ответы не удвоены', () => {
    const server = new Server(file);
    server.send(4);
    expect(server.send(6, NOW, 2).next).toBe(6 * STEP);
    server.send(6, LATER);
    expect(server.turns.at(-1)?.answers).toEqual(['два', 'три', 'четыре']);
  });
});

describe('до первого хода', () => {
  it('каталог запуска — из первой части, где он назван, а не из последней', () => {
    const rows = ['broken', 'broken', said(1), said(2)] as const;
    const [early, late] = [
      new SampleFile(rows, '/w/school'),
      new SampleFile(rows, '/w/polis'),
    ];
    const session = newSession();
    const first = early.part(0, 1);
    expect(expectOk(session.accept(first, [], NOW)).kept).toBe(0);
    const second = late.part(1, 2, FILE, first.rest(0));
    expect(expectOk(session.accept(second, [], NOW)).kept).toBe(0);
    const third = late.part(2, 4, FILE, second.rest(0));
    expect(expectOk(session.accept(third, [], NOW))).toMatchObject({
      turns: [{ projectId: SCHOOL, count: 1 }],
      dropped: { broken: 2 },
    });
  });

  it('ходов нет, а файл затих — принят весь; первый ход потом — по каталогу запуска', () => {
    const server = new Server(
      new SampleFile(['broken', said(20), said(21)], '/w/school'),
    );
    server.send(1);
    expect(server.send(1, LATER)).toMatchObject({
      kept: STEP,
      dropped: { broken: 1 },
    });
    expect(server.send(3, LATER).turns).toEqual([
      { projectId: SCHOOL, count: 1 },
    ]);
  });

  it('каталога ещё не назвали — файл стоит на нуле и в тишине', () => {
    const rows = ['broken', said(20), said(21)] as const;
    const unnamed = new SampleFile(rows, null);
    const server = new Server(unnamed);
    server.send(1);
    expect(server.send(1, LATER)).toMatchObject({ kept: 0, next: STEP });
    expect(server.open).toBeDefined();
  });

  it('строки после последнего хода тишина тоже принимает', () => {
    const server = new Server(new SampleFile([said(0), 'broken'], null));
    server.send(1);
    server.send(1, LATER);
    server.send(2, LATER);
    expect(server.send(2, LATER + 15 * MINUTE).kept).toBe(2 * STEP);
  });

  it('проект файла — каталог запуска; чужой каталог — никакой', () => {
    const files = ['/w/school/src', '/w/alien'].map((launch) => {
      const server = new Server(new SampleFile([said(0)], launch));
      server.send(1);
      return server.mark?.projectId;
    });
    expect(files).toEqual([SCHOOL, undefined]);
  });

  it('последний ход был чужим — каталог запуска уже ни при чём', () => {
    const rows = [said(0), work(1, 'alien'), said(2), work(3), said(4)];
    const server = new Server(new SampleFile(rows));
    server.send(3);
    expect(server.mark?.projectId).toBeUndefined();
    expect(server.send(4).kept).toBe(2 * STEP);
    expect(server.mark?.projectId).toBeUndefined();
    expect(server.send(5).dropped.outside).toBe(1);
  });
});
