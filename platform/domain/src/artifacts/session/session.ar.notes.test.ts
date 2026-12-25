import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import type { SessionAr } from './session.ar';
import {
  FILE,
  MINUTE,
  newSession,
  noted,
  POLIS,
  ran,
  SampleFile,
  SCHOOL,
  STEP,
  said,
  T0,
  work,
} from './session.ar.fixture';
import type { OpenTurn } from './session-part';

// Запись агента внутри сессии: чью работу она забирает и где кончает дело.

type Rows = ConstructorParameters<typeof SampleFile>[0];

const QUIET = 15 * MINUTE;
const NOW = T0 + 600 * MINUTE;
const TEXT = { topic: 'Вход', phrase: 'Войти можно' };
const explicit = { explicit: true } as const;

let last = 0;
const newId = () => testUuid(`note-${++last}`);

/** Файл сессии на сервере: шлёт только новое и помнит незаконченный ход. */
class Sent {
  private open: OpenTurn | undefined;
  private next = 0;

  constructor(
    readonly session: SessionAr,
    private readonly file: SampleFile,
    private readonly name = FILE,
  ) {}

  to(row: number, at = NOW) {
    const part = this.file.part(this.next / STEP, row, this.name, this.open);
    const res = expectOk(this.session.accept(part, [], at));
    this.open = part.rest(res.kept);
    this.next = res.next;
    return res;
  }
}

/** Файл принят и затих. */
const accepted = (rows: Rows, launch?: string, session = newSession()) => {
  const sent = new Sent(session, new SampleFile(rows, launch));
  sent.to(rows.length);
  sent.to(rows.length, NOW + QUIET);
  return session;
};
const cut = (session: SessionAr, at = NOW + QUIET) => {
  expectOk(session.cutChunks(newId, at));
  return session;
};
/** Куски: проект, слова записи и ходы — по номерам строк. */
const chunks = (session: SessionAr) =>
  session
    .snapshot()
    .chunks.map(({ projectId, note, turns }) => [
      projectId,
      note?.texts.join(' | '),
      turns.map((key) => key.split(':')[1]).join(' '),
    ]);
const cutOf = (rows: Rows, launch?: string) =>
  chunks(cut(accepted(rows, launch)));

describe('запись кончает ход', () => {
  const rows = [
    said(0, 'почини вход'),
    work(1, 'polis', ['чиню']),
    noted(2, 'polis', 'Войти можно.', { stage: 3, blocker: 'Ждём доступ' }),
    work(3, undefined, ['готово']),
    said(6, 'дальше'),
    work(7, 'polis'),
  ];

  it('после неё — новый ход, без реплики; слова и стадия — в самой записи', () => {
    const { turns } = accepted(rows).snapshot();
    expect(turns).toMatchObject([
      {
        line: 'l0',
        endedAt: T0 + 2 * MINUTE,
        answers: ['чиню'],
        note: {
          projectId: POLIS,
          stage: 3,
          text: 'Войти можно.',
          blocker: 'Ждём доступ',
        },
      },
      { line: 'l3', startedAt: T0 + 3 * MINUTE, answers: ['готово'] },
      { line: 'l4' },
    ]);
    expect(turns[1]?.reply).toBeUndefined();
  });

  it('ход с записью принят сразу: до следующей строки слова в памяти не ждут', () => {
    const sent = new Sent(newSession(), new SampleFile(rows));
    expect(sent.to(3)).toMatchObject({ kept: 3 * STEP, next: 3 * STEP });
    expect(sent.session.snapshot().turns).toHaveLength(1);
  });

  it('целиком и построчно — одни ходы и одни куски', () => {
    const sent = new Sent(newSession(), new SampleFile(rows));
    for (let to = 1; to <= rows.length; to++) sent.to(to);
    sent.to(rows.length, NOW + QUIET);
    const whole = accepted(rows);
    expect(sent.session.snapshot().turns).toEqual(whole.snapshot().turns);
    expect(chunks(cut(sent.session))).toEqual(chunks(cut(whole)));
  });

  it('секреты вырезаны и из записи', () => {
    const { turns } = accepted([
      said(0),
      noted(1, 'polis', 'PASSWORD=hunter', { blocker: 'PASSWORD=hunter' }),
    ]).snapshot();
    expect(JSON.stringify(turns)).not.toContain('hunter');
    expect(turns[0]?.cut).toEqual([{ what: 'password', count: 2 }]);
  });

  it('копия сессии второй записи не даёт', () => {
    const original = accepted(rows);
    const copy = newSession('copy');
    const part = new SampleFile(rows).part();
    expectOk(copy.accept(part, [original], NOW));
    expect(copy.snapshot().turns).toEqual([]);
  });
});

describe('час человека от записей не меняется', () => {
  type Works = ReturnType<SessionAr['unrecorded']>;
  /** Реплики, как их прочтёт «Труд»: минута и сколько она длилась. */
  const hours = (works: Works) =>
    works
      .flatMap(({ turns }) => turns)
      .filter(({ reply, onlyReply }) => reply && !onlyReply)
      .map(({ startedAt, nextReplyAt }) => [
        (startedAt - T0) / MINUTE,
        Math.min(nextReplyAt ?? NOW, startedAt + QUIET) - startedAt,
      ])
      .toSorted(([a = 0], [b = 0]) => a - b);
  const record = (session: SessionAr, at: number) => {
    cut(session, at);
    for (const id of session.waiting(at)) {
      expectOk(session.parsed(id, TEXT, 'm', at));
    }
    const works = session.unrecorded();
    for (const { workId } of works) expectOk(session.recorded(workId, at));
    return works;
  };

  const plain = [
    said(0),
    work(1, 'polis'),
    work(4, 'polis'),
    said(10),
    work(12, 'school'),
    work(20, 'alien'),
    said(30),
    work(31, 'polis'),
    said(40),
  ];
  const withNotes = [
    ...plain.slice(0, 2),
    noted(2, 'polis', 'раз'),
    noted(3, 'school', 'два', explicit),
    ...plain.slice(2, 4),
    noted(11, 'polis', 'три'),
    ...plain.slice(4, 7),
    noted(30, 'polis', 'четыре'),
    ...plain.slice(7),
    noted(41, 'polis', 'пять'),
  ];
  const expected = [
    [0, 10 * MINUTE],
    [10, QUIET],
    [30, 10 * MINUTE],
    [40, QUIET],
  ];

  it('сессия одним файлом', () => {
    for (const rows of [plain, withNotes]) {
      expect(hours(record(accepted(rows), NOW + QUIET))).toEqual(expected);
    }
  });

  it('каждый обрыв лёг своим куском: следующая реплика находит прежнюю', () => {
    const session = newSession();
    const sent = new Sent(session, new SampleFile(withNotes));
    const labor = new Map<string, Works[number]>();
    for (let to = 1; to <= withNotes.length; to++) {
      const at = NOW + to * 60 * MINUTE;
      sent.to(to, at);
      // Клиент закрывает тишиной только ход, за которым больше ничего нет.
      if (withNotes[to]?.reply || to === withNotes.length) {
        sent.to(to, at + QUIET);
      }
      for (const one of record(session, at + 2 * QUIET)) {
        labor.set(one.workId, one);
      }
    }
    expect(hours([...labor.values()])).toEqual(expected);
  });
});

describe('чью работу забирает запись', () => {
  it('всё от прошлой записи до себя; одна запись — один кусок', () => {
    expect(
      cutOf([
        said(0),
        work(1, 'polis'),
        said(5),
        work(6),
        noted(7, 'polis', 'раз'),
        said(10),
        work(11, 'polis'),
        noted(12, 'polis', 'два'),
      ]),
    ).toEqual([
      [POLIS, 'раз', 'l0 l2'],
      [POLIS, 'два', 'l5'],
    ]);
  });

  it('разобранное до неё остаётся как есть', () => {
    const rows = [
      said(0),
      work(1, 'polis'),
      said(60),
      work(61, 'polis'),
      noted(62, 'polis', 'раз'),
    ];
    const sent = new Sent(newSession(), new SampleFile(rows));
    sent.to(2);
    sent.to(2, NOW + QUIET);
    cut(sent.session);
    sent.to(5, NOW + 2 * QUIET);
    expect(chunks(cut(sent.session, NOW + 3 * QUIET))).toEqual([
      [POLIS, undefined, 'l0'],
      [POLIS, 'раз', 'l2'],
    ]);
  });

  it('другой проект по каталогу остаётся себе; с `--project` забирается всё', () => {
    const rows = (note: object) => [
      said(0),
      work(1, 'school'),
      said(5),
      work(6, 'polis'),
      noted(7, 'polis', 'раз', note),
    ];
    expect(cutOf(rows({}))).toEqual([
      [POLIS, 'раз', 'l2'],
      [SCHOOL, undefined, 'l0'],
    ]);
    expect(cutOf(rows(explicit))).toEqual([[POLIS, 'раз', 'l0 l2']]);
  });

  it('ход, где стоит запись, — её, хоть файлы и другого проекта', () => {
    expect(
      cutOf([said(0), work(1, 'school'), noted(2, 'polis', 'раз')]),
    ).toEqual([[POLIS, 'раз', 'l0']]);
  });

  it('проект сказан, каталог не назван — берётся ход, где стоит запись, и только он', () => {
    const rows = [
      said(0, 'тайна'),
      work(1, 'alien', ['тайна']),
      said(5),
      work(6, 'alien', ['сделал']),
      noted(7, 'polis', 'раз', explicit),
      said(9, 'тайна'),
      work(10, undefined, ['тайна']),
    ];
    const session = cut(accepted(rows, '/w/alien'));
    expect(chunks(session)).toEqual([[POLIS, 'раз', 'l2']]);
    expect(JSON.stringify(session.snapshot())).not.toContain('тайна');
  });

  it('проекта с таким именем нет — ход по каталогу, слова остаются словами агента', () => {
    const rows = [
      said(0),
      work(1, 'polis', ['чиню']),
      noted(2, 'завод', 'Войти можно.', { blocker: 'Ждём доступ' }),
    ];
    const file = new SampleFile(rows);
    expect(file.part().unknown).toEqual(['studio/завод']);
    const session = cut(accepted(rows));
    expect(chunks(session)).toEqual([[POLIS, undefined, 'l0']]);
    expect(session.snapshot().turns[0]?.answers).toEqual([
      'чиню',
      'Войти можно.',
      'Ждём доступ',
    ]);
  });

  it('помощник — по времени: кончил до записи — её, после — уже нет', () => {
    const session = accepted([
      said(0),
      work(1, 'polis'),
      noted(10, 'polis', 'раз'),
    ]);
    for (const [name, minute] of [
      ['early.jsonl', 5],
      ['late.jsonl', 9],
    ] as const) {
      const rows = [work(minute, 'polis'), work(minute + 2, 'polis')];
      const file = new SampleFile(rows);
      const sent = new Sent(session, file, name);
      sent.to(2);
      sent.to(2, NOW + QUIET);
    }
    const projects = cut(session, NOW + QUIET).snapshot().chunks;
    expect(
      projects.map(({ note, turns }) => [note?.texts[0], turns.length]),
    ).toEqual([
      ['раз', 2],
      [undefined, 1],
    ]);
  });
});

describe('записи подряд', () => {
  it('вся работа — о второй: первой достаётся ход, где стоит вторая', () => {
    expect(
      cutOf([
        said(0),
        work(1, 'school'),
        noted(2, 'polis', 'вход'),
        noted(3, 'school', 'меню', explicit),
      ]),
    ).toEqual([
      [POLIS, 'вход', 'l3'],
      [SCHOOL, 'меню', 'l0'],
    ]);
  });

  const both = [
    said(0),
    work(1, 'polis'),
    said(5),
    work(6, 'school'),
    noted(7, 'polis', 'вход'),
    work(8, undefined, ['и второе']),
    noted(9, 'school', 'меню', explicit),
  ];

  it('ход — той записи, чей проект по каталогу; остальное — первой', () => {
    expect(cutOf(both)).toEqual([
      [POLIS, 'вход', 'l0'],
      [SCHOOL, 'меню', 'l2 l5'],
    ]);
    const alien = [said(-5), work(-4, 'polis'), ...both.slice(4)];
    expect(cutOf(alien)).toEqual([
      [POLIS, 'вход', 'l0'],
      [SCHOOL, 'меню', 'l3'],
    ]);
  });

  it('обе в выводе одной команды — обе целы', () => {
    const [first] = noted(7, 'polis', 'вход').notes ?? [];
    const [second] = noted(7, 'school', 'меню', explicit).notes ?? [];
    const rows = [
      ...both.slice(0, 4),
      { ...work(7), notes: [first, second].flatMap((note) => note ?? []) },
    ];
    expect(cutOf(rows).map(([id, text]) => [id, text])).toEqual([
      [POLIS, 'вход'],
      [SCHOOL, 'меню'],
    ]);
  });

  it('между ними реплика или работа — это уже не подряд', () => {
    const rows = (...between: Rows) => [
      said(0),
      work(1, 'school'),
      noted(2, 'polis', 'вход', explicit),
      ...between,
      noted(9, 'school', 'меню', explicit),
    ];
    expect(cutOf(rows(said(5)))).toEqual([
      [POLIS, 'вход', 'l0'],
      [SCHOOL, 'меню', 'l3'],
    ]);
    expect(cutOf(rows(work(5, 'polis')))).toEqual([
      [POLIS, 'вход', 'l0'],
      [SCHOOL, 'меню', 'l3'],
    ]);
  });
});

describe('ошибся проектом: та же фраза сразу следом с другим', () => {
  const wrong = [said(0), work(1, 'polis'), noted(2, 'polis', 'раз')];
  const moved = [SCHOOL, 'раз', 'l0 l3'];

  it('прежней записи нет, её работа — у новой, как бы проект ни назвали', () => {
    for (const note of [explicit, {}]) {
      const rows = [...wrong, noted(3, 'school', 'раз', note)];
      expect(cutOf(rows)).toEqual([moved]);
    }
    // Коммит в прежнем каталоге — хвост новой записи.
    const tail = [...wrong, noted(3, 'school', 'раз'), work(4, 'polis')];
    expect(cutOf(tail)).toEqual([[SCHOOL, 'раз', 'l0 l3 l4']]);
  });

  it('помеха переходит, стадия — нет: она прежнего проекта', () => {
    const rows = [
      said(0),
      noted(1, 'polis', 'раз', { stage: 2, blocker: 'ждём ключ' }),
      noted(2, 'school', 'раз', explicit),
    ];
    const { chunks } = cut(accepted(rows)).snapshot();
    expect(chunks.map(({ note }) => note)).toEqual([
      { texts: ['раз'], blocker: 'ждём ключ' },
    ]);
  });

  it('передумал обратно — одна запись; прежняя другая фраза того проекта цела', () => {
    const back = [
      ...wrong,
      noted(3, 'school', 'раз', explicit),
      noted(4, 'polis', 'раз', explicit),
    ];
    expect(cutOf(back)).toEqual([[POLIS, 'раз', 'l0 l3 l4']]);
    const rows = [
      ...wrong,
      noted(3, 'polis', 'два'),
      noted(4, 'school', 'два', explicit),
    ];
    expect(cutOf(rows).map(([id, text]) => [id, text])).toEqual([
      [POLIS, 'раз'],
      [SCHOOL, 'два'],
    ]);
  });

  it('между ними реплика или работа — две записи', () => {
    for (const between of [said(3), ran(3)]) {
      const rows = [...wrong, between, noted(4, 'school', 'раз', explicit)];
      expect(cutOf(rows).map(([id]) => id)).toEqual([POLIS, SCHOOL]);
    }
  });
});

describe('граница дела', () => {
  const deed = [said(0), work(1, 'polis'), noted(2, 'polis', 'раз')];

  it('«готово» и «спасибо» после последней записи — к ней; новая работа — отдельно', () => {
    expect(
      cutOf([
        ...deed,
        work(3, undefined, ['готово']),
        said(5, 'спасибо'),
        work(6, undefined, ['ок']),
        said(8, 'ещё'),
        work(9, 'polis'),
        said(11, 'спасибо'),
      ]),
    ).toEqual([
      [POLIS, 'раз', 'l0 l3 l4'],
      [POLIS, undefined, 'l6 l8'],
    ]);
  });

  it('«готово» после записи — её, хоть дальше и есть другая', () => {
    const rows = [
      ...deed,
      work(3, undefined, ['готово']),
      said(5),
      work(6, 'polis'),
      noted(7, 'polis', 'два'),
    ];
    expect(cutOf(rows)).toEqual([
      [POLIS, 'раз', 'l0 l3'],
      [POLIS, 'два', 'l4'],
    ]);
  });

  it('того же проекта без работы между ними — одна запись со всеми фразами, и после реплики', () => {
    for (const between of [[], [said(4, 'не так')]]) {
      const rows = [...deed, ...between, noted(5, 'polis', 'верно')];
      expect(cutOf(rows).map(([id, text]) => [id, text])).toEqual([
        [POLIS, 'раз | верно'],
      ]);
    }
  });

  it('стадия и помеха — последние названные; повтор той же фразы её не удваивает', () => {
    const session = cut(
      accepted([
        said(0),
        noted(1, 'polis', 'раз', { stage: 2, blocker: 'ждём ключ' }),
        noted(2, 'polis', 'два', { stage: 3 }),
        noted(3, 'polis', 'раз', { blocker: 'ждём доступ' }),
      ]),
    );
    expect(session.snapshot().chunks.map(({ note }) => note)).toEqual([
      { texts: ['два', 'раз'], stage: 3, blocker: 'ждём доступ' },
    ]);
  });

  it('помеха — из последней фразы: сняли её — помехи нет; повтор той же фразы прежнюю дополняет', () => {
    const noteOf = (...notes: Rows) =>
      cut(accepted([said(0), ...notes])).snapshot().chunks[0]?.note;
    const blocked = noted(1, 'polis', 'раз', { blocker: 'ждём ключ' });
    expect(noteOf(blocked, said(2), noted(3, 'polis', 'два'))).toEqual({
      texts: ['раз', 'два'],
    });
    expect(noteOf(blocked, noted(3, 'polis', 'раз', { stage: 2 }))).toEqual({
      texts: ['раз'],
      stage: 2,
      blocker: 'ждём ключ',
    });
  });

  it('хвост короче пяти минут — к записи, и время его тоже; ровно пять — уже отдельно', () => {
    const rows = (end: number) => [
      ...deed,
      work(3, 'polis'),
      { ...work(0, 'polis'), at: T0 + end },
      said(20, 'спасибо'),
    ];
    const edge = 7 * MINUTE;
    const session = cut(accepted(rows(edge - 1)));
    expect(chunks(session)).toEqual([[POLIS, 'раз', 'l0 l3 l5']]);
    expect(chunks(cut(accepted(rows(edge))))).toEqual([
      [POLIS, 'раз', 'l0'],
      [POLIS, undefined, 'l3 l5'],
    ]);
  });

  it('работа после реплики — не хвост, хоть и короткая', () => {
    expect(cutOf([...deed, said(3), work(4, 'polis')])).toEqual([
      [POLIS, 'раз', 'l0'],
      [POLIS, undefined, 'l3'],
    ]);
  });

  it('хвост в другом проекте — его, если запись без `--project`', () => {
    const rows = (note: object) => [
      said(0),
      work(1, 'polis'),
      noted(2, 'polis', 'раз', note),
      work(3, 'school'),
    ];
    expect(cutOf(rows({}))).toEqual([
      [POLIS, 'раз', 'l0'],
      [SCHOOL, undefined, 'l3'],
    ]);
    expect(cutOf(rows(explicit))).toEqual([[POLIS, 'раз', 'l0 l3']]);
  });

  it('хвост после записей подряд — той, чей проект он трогал', () => {
    expect(
      cutOf([
        said(0),
        work(1, 'polis'),
        noted(2, 'polis', 'вход'),
        noted(3, 'school', 'меню', explicit),
        work(4, 'polis'),
      ]),
    ).toEqual([
      [POLIS, 'вход', 'l0 l4'],
      [SCHOOL, 'меню', 'l3'],
    ]);
  });

  it('между ними работа, хоть путей и не видно, — два дела, обе фразы целы', () => {
    const rows = [...deed, said(4), ran(5), noted(6, 'polis', 'два')];
    expect(cutOf(rows)).toEqual([
      [POLIS, 'раз', 'l0'],
      [POLIS, 'два', 'l3'],
    ]);
  });

  it('первая уже разобрана — вторая даёт свой кусок', () => {
    const rows = [...deed, noted(40, 'polis', 'два')];
    const sent = new Sent(newSession(), new SampleFile(rows));
    sent.to(3);
    cut(sent.session);
    sent.to(4, NOW + QUIET);
    expect(chunks(cut(sent.session, NOW + 2 * QUIET))).toEqual([
      [POLIS, 'раз', 'l0'],
      [POLIS, 'два', 'l3'],
    ]);
  });
});

describe('кусок с записью', () => {
  const rows = [
    said(0, 'обсудим'),
    noted(1, 'polis', 'Решили так.', { stage: 2, blocker: 'Ждём доступ' }),
  ];

  it('идёт к модели, даже если файлов не касались; слова записи — отдельно от разговора', () => {
    const session = cut(accepted(rows));
    const [id = ''] = session.waiting(NOW + QUIET);
    const talk = session.talkOf(id)?.text({ name: 'Полис', result: 'Учёт' });
    expect(talk).toBe(
      [
        'Проект: Полис',
        'Что он обещает: Учёт',
        'Запись агента: Решили так.',
        'Что мешает, по словам агента: Ждём доступ',
        'Разговор:',
        'Человек: обсудим',
      ].join('\n\n'),
    );
  });

  it('фраз несколько — модель видит каждую, по порядку', () => {
    const blocker = 'Ждём ключ';
    const more = [...rows, noted(2, 'polis', 'Нет, иначе.', { blocker })];
    const session = cut(accepted(more));
    const [id = ''] = session.waiting(NOW + QUIET);
    const talk = session.talkOf(id)?.text({ name: 'Полис', result: 'Учёт' });
    expect(talk).toContain(
      [
        'Запись агента: Решили так.',
        'Запись агента: Нет, иначе.',
        'Что мешает, по словам агента: Ждём ключ',
        'Разговор:',
      ].join('\n\n'),
    );
  });

  it('стадия — «Труду», без слов записи; скрыли — слов записи нет', () => {
    const session = cut(accepted(rows));
    const [id = ''] = session.waiting(NOW + QUIET);
    expectOk(session.parsed(id, TEXT, 'm', NOW + QUIET));
    const [parsed] = session.unrecorded();
    expect(parsed?.stage).toBe(2);
    expect(JSON.stringify(parsed)).not.toContain('Решили');

    expectOk(session.erased(id, NOW + QUIET));
    expect(JSON.stringify(session.snapshot())).not.toMatch(
      /Решили|Ждём|обсудим/,
    );
    expect(session.unrecorded()[0]?.stage).toBe(2);
  });

  it('ждёт — у проекта записи, а не каталога', () => {
    const session = accepted([
      said(0),
      work(1, 'school'),
      noted(2, 'polis', 'раз', explicit),
    ]);
    const waiting = [{ projectId: POLIS, waitingSince: T0 }];
    expect(session.inFlight()).toMatchObject(waiting);
    expect(session.inFlight()).toHaveLength(1);
    expect(cut(session).inFlight()).toMatchObject(waiting);
  });

  describe('работа дольше четырёх часов', () => {
    const HALF_HOUR = 2 * QUIET;
    const start = (minutes: number) => [
      said(0),
      ...Array.from({ length: minutes / 10 }, (_, i) =>
        work(10 * (i + 1), 'polis'),
      ),
      noted(minutes + 1, 'polis', 'раз'),
      noted(minutes + 1.5, 'school', 'два', explicit),
    ];
    /** Записи пришли в `NOW`, остальное — позже. */
    const sending = (rows: Rows, before: number) => {
      const sent = new Sent(newSession(), new SampleFile(rows));
      sent.to(before);
      return sent;
    };

    it('хвост и повтор доходят до записи', () => {
      const rows = [
        ...start(250),
        work(253, 'school'),
        noted(253.5, 'school', 'два, выпущено'),
      ];
      const [tail, again] = [rows.toSpliced(-1), rows.toSpliced(-2, 1)];
      for (const [file, texts] of [
        [tail, 'два'],
        [again, 'два | два, выпущено'],
      ] as const) {
        const sent = sending(file, file.length - 1);
        cut(sent.session, NOW + MINUTE);
        sent.to(file.length, NOW + 5 * MINUTE);
        cut(sent.session, NOW + 6 * MINUTE);
        sent.to(file.length, NOW + 20 * MINUTE);
        const got = chunks(cut(sent.session, NOW + 20 * MINUTE));
        expect(got.map(([id, text]) => [id, text])).toEqual([
          [POLIS, 'раз'],
          [SCHOOL, texts],
        ]);
      }
    });

    it('работают дальше без передышки — записанное ждёт полчаса, и обе записи разом', () => {
      for (const [minutes, count] of [
        [250, 2],
        [200, 0],
      ] as const) {
        const rows = [...start(minutes), work(minutes + 5), work(minutes + 9)];
        const sent = sending(rows, rows.length - 1);
        sent.to(rows.length, NOW + 29 * MINUTE);
        cut(sent.session, NOW + HALF_HOUR - 1);
        expect(chunks(sent.session)).toEqual([]);
        cut(sent.session, NOW + HALF_HOUR);
        expect(chunks(sent.session)).toHaveLength(count);
      }
    });
  });
});
