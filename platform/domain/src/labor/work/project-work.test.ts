import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import { ProjectWork } from './project-work';
import {
  ANN,
  at,
  HOUR,
  MINUTE,
  OLEG,
  PROJECT,
  said,
  T0,
  turn,
  work,
} from './work.ar.fixture';

type Turns = Parameters<typeof work>[1][number][];

const text = (topic: string, phrase: string, blocker?: string) => ({
  text: { topic, phrase, ...(blocker && { blocker }) },
});

describe('ProjectWork: темы', () => {
  const works = [
    work('d', [turn(40, 50)], text('Меню', 'короче')),
    work('c', [turn(30, 35)], text(' вход ', 'войти можно')),
    work('b', [turn(20, 25)], { text: undefined }),
    work('a', [turn(0, 10)], text('Вход', 'нашли причину', 'ждём адрес')),
  ];

  it('по темам, новые сверху; имя и затор — от последней записи темы', () => {
    const { topics } = new ProjectWork(works, [], {}).summary();
    expect(topics).toEqual([
      {
        topic: 'Меню',
        blocker: undefined,
        works: [
          {
            workId: testUuid('d'),
            projectId: PROJECT,
            endedAt: at(50),
            phrase: 'короче',
          },
        ],
      },
      {
        topic: ' вход ',
        blocker: undefined,
        works: [
          {
            workId: testUuid('c'),
            projectId: PROJECT,
            endedAt: at(35),
            phrase: 'войти можно',
          },
          {
            workId: testUuid('a'),
            projectId: PROJECT,
            endedAt: at(10),
            phrase: 'нашли причину',
          },
        ],
      },
    ]);
  });

  it('затор последней виден; решённый раньше — нет', () => {
    const [, , , first] = works;
    if (!first) throw new Error('нет записи');
    const { topics } = new ProjectWork([first], [], {}).summary();
    expect(topics[0]?.blocker).toBe('ждём адрес');
  });

  it('одно имя у разных целей — разные темы: помеха — от последней записи своей', () => {
    const inside = { projectId: testUuid('inside') };
    const topics = (...found: ReturnType<typeof work>[]) =>
      new ProjectWork(found, [], {}).summary().topics.map((one) => ({
        ...{ topic: one.topic, blocker: one.blocker },
        works: one.works.map(({ workId, projectId }) => [workId, projectId]),
      }));
    const outer = work('e', [turn(60, 70)], text('Вход', 'проверили'));
    const stuck = { ...text(' вход', 'начали', 'нет ключа'), ...inside };
    const held = work('f', [turn(40, 50)], stuck);
    const early = work('g', [turn(20, 30)], text('вход', 'искали', 'нет прав'));
    const own = {
      ...{ topic: 'Вход', blocker: undefined },
      works: ['e', 'g'].map((name) => [testUuid(name), PROJECT]),
    };
    expect(topics(outer, held, early)).toEqual([
      own,
      {
        ...{ topic: ' вход', blocker: 'нет ключа' },
        works: [[testUuid('f'), inside.projectId]],
      },
    ]);
    const solved = { ...text('Вход', 'ключ дали'), ...inside };
    const after = work('i', [turn(52, 54)], solved);
    expect(topics(outer, after, held, early)).toEqual([
      own,
      {
        ...{ topic: 'Вход', blocker: undefined },
        works: ['i', 'f'].map((name) => [testUuid(name), inside.projectId]),
      },
    ]);
  });

  it('фраза — в промежутке, где работа кончилась; время — и в другом', () => {
    const one = (from: number, to: number) => {
      const period = { from: at(from), to: at(to) };
      const found = new ProjectWork([works[0] as never], [], period).summary();
      return [found.topics.length, found.time.agents / MINUTE];
    };
    expect(one(0, 50)).toEqual([0, 10]);
    expect(one(45, 51)).toEqual([1, 5]);
    expect(one(50, 60)).toEqual([1, 0]);
  });
});

describe('ProjectWork: остальное', () => {
  const secret = work('h', [said(20, 60), turn(80, 90)], { personId: OLEG });
  expectOk(secret.hide(at(100)));

  it('скрытое — отдельно: сколько записей и времени; в общем оно тоже', () => {
    const [open, more] = [work('a', [said(0, 3)]), work('b', [turn(0, 3)])];
    const summary = new ProjectWork([secret, open, more], [], {}).summary();
    expect(summary.topics.map(({ topic }) => topic)).toEqual(['Вход']);
    expect(summary.hidden).toEqual({
      works: 1,
      time: {
        human: 15 * MINUTE,
        replies: 1,
        remote: 0,
        shared: 0,
        agents: 35 * MINUTE,
      },
    });
    expect(summary.time.human).toBe(30 * MINUTE);
    expect(summary.people).toEqual([OLEG, ANN]);
    expect(new ProjectWork([open], [], {}).summary().hidden).toBeUndefined();
  });

  it('записано или поправлено не раньше конца промежутка — названо числом', () => {
    const to = T0 + 2 * HOUR;
    const retimed = work('c', [said(0, 3)]);
    expectOk(retimed.retimed([said(0, 3, { next: 9 })], to));
    const works = [
      retimed,
      work('b', [turn(0, 9)], {}, to),
      work('a', [turn(0, 9)], {}, to - 1),
    ];
    expect(new ProjectWork(works, [], { to }).summary().late).toBe(2);
    expect(new ProjectWork(works, [], {}).summary().late).toBe(0);
  });
});

describe('ProjectWork: чьи записи в промежутке', () => {
  const asked = (
    from: number,
    to: number,
    works: ReturnType<typeof work>[],
  ) => {
    const period = { from: at(from), to: at(to) };
    return new ProjectWork(works, [], period).summary();
  };

  it('охватывает промежуток краями: ни людей, ни late, ни скрытого', () => {
    const around = work('a', [said(0, 1, { next: 40 }), said(40, 41)]);
    const hidden = work('h', [turn(0, 1), turn(40, 41)], { personId: OLEG });
    expectOk(hidden.hide(at(50)));
    // И ровно в конец часа: реплика на нулевой минуте кончается на 15-й.
    for (const [from, to] of [
      [20, 30],
      [15, 40],
    ] as const) {
      expect(asked(from, to, [around, hidden])).toMatchObject({
        topics: [],
        people: [],
        hidden: undefined,
        late: 0,
      });
    }
  });

  it('есть время или конец в промежутке — запись считается', () => {
    const people = (from: number, to: number, ...turns: Turns) =>
      asked(from, to, [work('a', turns)]).people;
    // Только час человека: ход кончился раньше, конец записи — позже.
    expect(people(5, 10, said(0, 1, { next: 40 }), said(40, 41))).toEqual([
      ANN,
    ]);
    // Только работа агента.
    expect(people(5, 10, turn(0, 7), turn(40, 41))).toEqual([ANN]);
    // Кончилась ровно в `from`: времени нет, фраза — здесь.
    expect(people(7, 10, turn(0, 7))).toEqual([ANN]);
    expect(people(7, 10, turn(0, 1), turn(7, 7))).toEqual([ANN]);
    expect(people(0, 7, turn(7, 9))).toEqual([]);
    // Конец в `to` не входит; кончилась раньше, а час доходит ровно до `from`.
    expect(people(3, 7, turn(0, 1), turn(7, 7))).toEqual([]);
    expect(people(15, 20, said(0, 1))).toEqual([]);
  });
});
