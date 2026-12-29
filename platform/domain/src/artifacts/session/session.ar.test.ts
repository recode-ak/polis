import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import type { SessionAr } from './session.ar';
import {
  FILE,
  GOAL,
  MINUTE,
  newSession,
  noted,
  POLIS,
  SampleFile,
  SCHOOL,
  STEP,
  said,
  T0,
  work,
} from './session.ar.fixture';
import type { SessionPart } from './session-part';

const NOW = T0 + 600 * MINUTE;
const LATER = NOW + 15 * MINUTE;

/** Часть пришла; другие сессии этих ходов не знают. */
const take = (session: SessionAr, part: SessionPart, at = NOW) =>
  expectOk(session.accept(part, [session], at));

const turns = (session: SessionAr) => session.snapshot().turns;

/** Весь файл принят, и хвост закрыт тишиной. */
const whole = (file: SampleFile) => {
  const session = newSession();
  const { kept } = take(session, file.part());
  const rest = take(session, file.part(kept / STEP), LATER);
  return { session, rest };
};

describe('SessionAr.accept: границы хода', () => {
  it('ход — от реплики до следующей; слова, время и чей он — в записи', () => {
    const file = new SampleFile([
      said(0, 'почини вход'),
      work(1, 'polis', ['смотрю', 'починил']),
      said(5, 'дальше', { source: 'channel' }),
      work(6),
    ]);
    const { session } = whole(file);

    expect(turns(session)).toEqual([
      {
        line: 'l0',
        projectId: POLIS,
        startedAt: T0,
        endedAt: T0 + MINUTE,
        nextReplyAt: T0 + 5 * MINUTE,
        touched: true,
        reply: { source: 'human', text: 'почини вход' },
        answers: ['смотрю', 'починил'],
        cut: [],
      },
      {
        line: 'l2',
        projectId: POLIS,
        startedAt: T0 + 5 * MINUTE,
        endedAt: T0 + 6 * MINUTE,
        touched: false,
        reply: { source: 'channel', text: 'дальше' },
        answers: [],
        cut: [],
      },
    ]);
  });

  it('пауза ровно 15 минут — тот же ход, на миллисекунду дольше — новый, без реплики', () => {
    const at = (ms: number) => ({ ...work(0, 'polis'), at: T0 + ms });
    const edge = 15 * MINUTE;
    const same = whole(new SampleFile([said(0), at(edge)])).session;
    expect(turns(same).map((t) => t.endedAt)).toEqual([T0 + edge]);

    const { session } = whole(new SampleFile([said(0), at(edge + 1)]));
    expect(turns(session).map((t) => [t.line, t.reply?.text])).toEqual([
      ['l0', 'сделай'],
      ['l1', undefined],
    ]);
  });

  it('реплика позже 15 минут прошлому ходу не названа: он кончился раньше', () => {
    const { session } = whole(new SampleFile([said(0), said(16), said(20)]));
    expect(turns(session).map((t) => t.nextReplyAt)).toEqual([
      undefined,
      T0 + 20 * MINUTE,
      undefined,
    ]);
  });

  it('агент начал сам — ход без реплики', () => {
    const { session } = whole(new SampleFile([work(0, 'polis', ['начал'])]));
    expect(turns(session)[0]).toMatchObject({ line: 'l0', answers: ['начал'] });
    expect(turns(session)[0]?.reply).toBeUndefined();
  });

  it('строки не по времени — конец хода не раньше начала', () => {
    const { session } = whole(new SampleFile([said(5), work(3, 'polis')]));
    expect(turns(session)[0]).toMatchObject({
      startedAt: T0 + 5 * MINUTE,
      endedAt: T0 + 5 * MINUTE,
    });
  });

  it('человек повторил то же слово — это вторая реплика, ответы не слиты', () => {
    const file = new SampleFile([
      said(0, 'да'),
      work(1, 'polis', ['раз']),
      said(2, 'да'),
      work(3, 'polis', ['два']),
    ]);
    const { session } = whole(file);
    expect(turns(session).map((t) => [t.reply?.text, t.answers])).toEqual([
      ['да', ['раз']],
      ['да', ['два']],
    ]);
  });
});

describe('SessionAr.accept: чей ход', () => {
  it('ходы — по проектам; чужой посчитан, но от него ничего не осталось', () => {
    const file = new SampleFile([
      said(0),
      work(1, 'polis'),
      said(2),
      work(3, 'school'),
      said(4, 'тайна'),
      work(5, 'alien', ['тайна']),
      said(6),
      work(7, 'school'),
      said(8),
    ]);
    const session = newSession();

    expect(take(session, file.part())).toEqual({
      kept: 8 * STEP,
      next: 9 * STEP,
      turns: [
        { projectId: POLIS, count: 1 },
        { projectId: SCHOOL, count: 2 },
      ],
      dropped: { outside: 1, known: 0, broken: 0 },
      cut: [],
    });
    expect(turns(session).map((t) => t.projectId)).toEqual([
      POLIS,
      SCHOOL,
      SCHOOL,
    ]);
    // Чужая реплика оставила только миг, на котором кончился час человека.
    expect(turns(session)[1]?.nextReplyAt).toBe(T0 + 4 * MINUTE);
    expect(JSON.stringify(session.snapshot())).not.toMatch(/тайна|alien/);
  });

  it('ход без файлов — где прошлый, и в следующей части; после чужого — чужой', () => {
    const file = new SampleFile(
      [
        said(0),
        work(1, 'school'),
        said(2),
        work(3),
        said(4),
        work(5, 'alien'),
        said(6),
        work(7),
        said(8),
      ],
      '/w/polis',
    );
    const session = newSession();
    // Обрыв — после каждого законченного хода: место прошлого берётся из записи.
    const counts = [
      take(session, file.part(0, 3)),
      take(session, file.part(2, 5)),
      take(session, file.part(4, 7)),
      take(session, file.part(6, 9)),
    ].map(({ turns, dropped }) => [turns[0]?.projectId, dropped.outside]);
    expect(counts).toEqual([
      [SCHOOL, 0],
      [SCHOOL, 0],
      [undefined, 1],
      [undefined, 1],
    ]);
    expect(turns(session).map((t) => t.touched)).toEqual([true, false]);
  });

  it('первый ход без файлов — где запустили; в служебном каталоге — ничей', () => {
    const rows = [said(0), said(1)];
    const [polis, nowhere] = ['/w/polis/src', '/tmp'].map((launch) =>
      take(newSession(), new SampleFile(rows, launch).part()),
    );
    expect(polis?.turns).toEqual([{ projectId: POLIS, count: 1 }]);
    expect(nowhere?.dropped.outside).toBe(1);
  });

  it('проект прошлого хода закрыли — ход без файлов уже ничей', () => {
    const file = new SampleFile([said(0), work(1, 'school'), said(2), said(3)]);
    const session = newSession();
    take(session, file.part(0, 3));
    const res = take(session, file.withoutProjects().part(2));
    expect(res).toMatchObject({ turns: [], dropped: { outside: 1 } });
  });

  it('трогал чужое меньше — ход тронул свой проект', () => {
    const file = new SampleFile([
      said(0),
      work(1, 'alien', [], 'read'),
      work(2, 'polis'),
    ]);
    expect(turns(whole(file).session)[0]).toMatchObject({
      projectId: POLIS,
      touched: true,
    });
  });
});

describe('SessionAr.accept: чистка', () => {
  it('секрет вырезан из реплики и ответа и посчитан; у чужого хода — не считается', () => {
    const token = `ghp_${'a1B2'.repeat(9)}`;
    const file = new SampleFile([
      said(0, `вот ${token}`),
      work(1, 'polis', [`взял ${token}`, 'PASSWORD=hunter']),
      said(2, token),
      work(3, 'alien'),
      said(4),
    ]);
    const session = newSession();
    const cut = [
      { what: 'token', count: 2 },
      { what: 'password', count: 1 },
    ];
    expect(take(session, file.part()).cut).toEqual(cut as never);
    const [turn] = turns(session);
    expect(turn).toMatchObject({
      reply: { text: 'вот [вырезано: токен]' },
      answers: ['взял [вырезано: токен]', 'PASSWORD=[вырезано: пароль]'],
      cut,
    });
  });

  it('счёт — по всем записанным ходам части', () => {
    const rows = [0, 1].map((m) => said(m, 'PASSWORD=hunter'));
    const { cut } = take(
      newSession(),
      new SampleFile([...rows, said(2)]).part(),
    );
    expect(cut).toEqual([{ what: 'password', count: 2 }]);
  });
});

describe('SessionAr.accept: докуда принят файл', () => {
  const file = new SampleFile([
    said(0),
    work(1, 'polis'),
    'broken',
    said(3),
    'broken',
    work(4),
  ]);

  it('последний ход открыт: kept — на его начале, битая до него посчитана', () => {
    const session = newSession();
    const res = take(session, file.part());
    expect(res).toMatchObject({ kept: 3 * STEP, next: 6 * STEP });
    expect(res.dropped.broken).toBe(1);
    expect(session.snapshot().files).toEqual([
      {
        file: FILE,
        kept: 3 * STEP,
        seen: { to: 6 * STEP, at: NOW },
        projectId: POLIS,
      },
    ]);
  });

  it('законченного хода нет — kept на месте, хоть бы строки и прошли', () => {
    const only = new SampleFile(['broken', said(0)]);
    const res = take(newSession(), only.part());
    expect(res).toMatchObject({ kept: 0, dropped: { broken: 0 } });
  });

  it('та же часть без прибавки 15 минут — ход закрыт, принято всё', () => {
    const session = newSession();
    take(session, file.part());
    const early = take(session, file.part(3), LATER - 1);
    expect(early).toMatchObject({ kept: 3 * STEP, turns: [] });

    const rest = take(session, file.part(3), LATER);
    expect(rest).toMatchObject({ kept: 6 * STEP, dropped: { broken: 1 } });
    expect(rest.turns).toEqual([{ projectId: POLIS, count: 1 }]);
    expect(turns(session)).toHaveLength(2);
  });

  it('прибавка начинает тишину заново', () => {
    const session = newSession();
    take(session, file.part(0, 5));
    expect(take(session, file.part(3), LATER).kept).toBe(3 * STEP);
    const at = LATER + 15 * MINUTE;
    expect(take(session, file.part(3), at - 1).kept).toBe(3 * STEP);
    expect(take(session, file.part(3), at).kept).toBe(6 * STEP);
  });

  it('повтор без нового ничего не пишет: версия прежняя', () => {
    const session = newSession();
    take(session, file.part());
    const { version } = session;
    take(session, file.part(3), NOW + 1);
    expect(session.version).toBe(version);
  });

  it('часть не с того места — отказ называет верное, ничего не меняется', () => {
    const session = newSession();
    const wrong = session.accept(file.part(3), [], NOW);
    expect(expectErr(wrong, 'SESSION_WRONG_FROM').payload).toEqual({
      kept: 0,
      next: 0,
    });
    take(session, file.part());
    const before = session.snapshot();
    const again = session.accept(file.part(), [], NOW);
    expect(expectErr(again, 'SESSION_WRONG_FROM').payload).toEqual({
      kept: 3 * STEP,
      next: 3 * STEP,
    });
    expect(session.snapshot()).toEqual(before);
  });

  it('у каждого файла сессии отметка своя', () => {
    const session = newSession();
    take(session, file.part());
    expect(take(session, file.part(0, 2, 'other.jsonl')).kept).toBe(0);
    expect(session.snapshot().files.map((f) => [f.file, f.kept])).toEqual([
      [FILE, 3 * STEP],
      ['other.jsonl', 0],
    ]);
  });

  it('нарезка ходов не меняет: целиком и построчно — одно и то же', () => {
    const long = new SampleFile([
      said(0),
      work(1, 'polis', ['а']),
      said(3, 'и'),
      work(20, 'school', ['б']),
      'broken',
      said(30, 'и'),
      work(31),
    ]);
    const session = newSession();
    let kept = 0;
    for (let to = 1; to <= 7; to++) {
      ({ kept } = take(session, long.part(kept / STEP, to)));
    }
    take(session, long.part(kept / STEP), LATER);
    expect(turns(session)).toEqual(turns(whole(long).session));
  });
});

describe('SessionAr.accept: внутри идёт вложенная', () => {
  const owners = (session: SessionAr) =>
    turns(session).map(({ line, projectId, touched }) => [
      ...[line, projectId, touched],
    ]);

  it('ходы до её начала — внешней, после — её, как ни режь файл', () => {
    const file = new SampleFile([
      said(0),
      work(1, 'polis'),
      said(3),
      work(4),
      said(6),
      work(7, 'polis'),
      said(9),
      work(10),
    ]).withGoal(2);
    const sliced = newSession();
    let kept = 0;
    for (let to = 1; to <= 8; to++) {
      ({ kept } = take(sliced, file.part(kept / STEP, to)));
    }
    take(sliced, file.part(kept / STEP), LATER);
    // Ход без файлов — где прошлый, а не заново по каталогу.
    const expected = [
      ['l0', POLIS, true],
      ['l2', POLIS, false],
      ['l4', GOAL, true],
      ['l6', GOAL, false],
    ];
    expect(owners(whole(file).session)).toEqual(expected);
    expect(owners(sliced)).toEqual(expected);
  });

  it('первый ход без файлов — её; и когда каталог запуска приняли до него', () => {
    const talk = new SampleFile([said(3), work(4)]).withGoal(2);
    expect(owners(whole(talk).session)).toEqual([['l0', GOAL, false]]);

    const opened = new SampleFile(['broken', said(3), work(4)]).withGoal(2);
    const session = newSession();
    take(session, opened.part(0, 1));
    take(session, opened.part(0, 1), LATER);
    take(session, opened.part(1), LATER);
    take(session, opened.part(1), LATER + 15 * MINUTE);
    expect(owners(session)).toEqual([['l1', GOAL, false]]);
  });

  it('начали посреди хода — ход внешней: и по каталогу, и по записи', () => {
    const file = new SampleFile([
      said(0),
      work(4, 'polis'),
      said(6),
      noted(9, 'polis', 'Готово'),
    ]);
    const byDir = whole(file.withGoal(2)).session;
    expect(owners(byDir)[0]).toEqual(['l0', POLIS, true]);
    const noteOwner = (minute: number) =>
      turns(whole(file.withGoal(minute)).session)[1]?.note?.projectId;
    expect(noteOwner(7)).toBe(POLIS);
    expect(noteOwner(5)).toBe(GOAL);
  });

  it('первый ход без файлов раньше её начала — внешней: каталог запуска — на миг хода', () => {
    const talk = new SampleFile([said(0), work(1)]).withGoal(2);
    expect(owners(whole(talk).session)).toEqual([['l0', POLIS, false]]);
  });

  it('её закрыли — ход без файлов ничей, пока не тронут проект', () => {
    const rows = [
      ...[said(3), work(4, 'polis'), said(6), work(7)],
      ...[said(9), work(10, 'polis')],
    ];
    const file = new SampleFile(rows);
    const session = newSession();
    take(session, file.withGoal(2).part(0, 3));
    take(session, file.part(2));
    take(session, file.part(4), LATER);
    expect(owners(session)).toEqual([
      ['l0', GOAL, true],
      ['l4', POLIS, true],
    ]);
  });

  it('закрыли другой проект — ход без файлов не ложится туда, где запустили', () => {
    const rows = [said(0), work(1, 'school'), said(6), work(7)];
    const session = newSession();
    take(session, new SampleFile(rows).part(0, 3));
    const file = new SampleFile(rows).withoutSchool();
    take(session, file.part(2));
    take(session, file.part(2), LATER);
    expect(owners(session)).toEqual([['l0', SCHOOL, true]]);
  });
});

describe('SessionAr.accept: поровну', () => {
  /** Ход, где два каталога трогали одинаково. */
  const both = (minute: number, ...dirs: ('polis' | 'school' | 'alien')[]) => [
    said(minute),
    ...dirs.map((dir) => work(minute + 1, dir)),
  ];
  /** Файл целиком и с границей части перед каждым ходом. */
  const cuts = (rows: ConstructorParameters<typeof SampleFile>[0]) => {
    const file = new SampleFile(rows);
    const sliced = newSession();
    let kept = 0;
    for (let to = 1; to <= rows.length; to++) {
      ({ kept } = take(sliced, file.part(kept / STEP, to)));
    }
    take(sliced, file.part(kept / STEP), LATER);
    return [whole(file).session, sliced].map((session) =>
      turns(session).map((t) => [t.line, t.projectId]),
    );
  };

  it('после хода вне проектов — тоже вне, как ни режь файл', () => {
    for (const dirs of [
      ['polis', 'alien'],
      ['alien', 'polis'],
    ] as const) {
      const rows = [said(0), work(1, 'alien'), ...both(2, ...dirs), said(4)];
      const [one, many] = cuts(rows);
      expect(one).toEqual([]);
      expect(many).toEqual([]);
    }
  });

  it('одни проекты после чужого хода — первый из них, как ни режь файл', () => {
    for (const [dirs, owner] of [
      [['polis', 'school'], POLIS],
      [['school', 'polis'], SCHOOL],
    ] as const) {
      const rows = [said(0), work(1, 'alien'), ...both(2, ...dirs), said(4)];
      const [one, many] = cuts(rows);
      expect(one?.[0]).toEqual(['l2', owner]);
      expect(many).toEqual(one as never);
    }
  });

  it('первый ход, запуск вне проектов: свои поровну — первый, с чужим — вне', () => {
    const taken = (...dirs: ('polis' | 'school' | 'alien')[]) =>
      take(
        newSession(),
        new SampleFile([...both(0, ...dirs), said(4)], '/tmp').part(),
      ).turns;
    expect(taken('school', 'polis')).toEqual([{ projectId: SCHOOL, count: 1 }]);
    expect(taken('polis', 'alien')).toEqual([]);
  });

  it('после хода проекта — его же, как ни режь файл', () => {
    const rows = [said(0), work(1, 'polis'), ...both(2, 'alien', 'polis')];
    const [one, many] = cuts(rows);
    expect(one).toEqual([
      ['l0', POLIS],
      ['l2', POLIS],
    ]);
    expect(many).toEqual(one as never);
  });
});

describe('SessionAr.accept: известный ход', () => {
  it('ход из копии другой сессии не берётся, новый — берётся', () => {
    const original = newSession();
    const rows = [said(0), work(1, 'polis'), said(2)];
    take(original, new SampleFile(rows).part());

    const copy = newSession('copy');
    const longer = new SampleFile([...rows, said(3)]);
    const res = expectOk(copy.accept(longer.part(), [original], NOW));

    expect(res).toMatchObject({
      kept: 3 * STEP,
      turns: [{ projectId: POLIS, count: 1 }],
      dropped: { outside: 0, known: 1, broken: 0 },
    });
    expect(turns(copy).map((t) => t.line)).toEqual(['l2']);
  });

  it('тот же номер строки в другое время — другой ход', () => {
    const original = newSession();
    take(original, new SampleFile([said(0), said(1)]).part());
    const other = new SampleFile([said(5), said(6)]);
    const res = newSession('other').accept(other.part(), [original], NOW);
    expect(expectOk(res).dropped.known).toBe(0);
  });
});
