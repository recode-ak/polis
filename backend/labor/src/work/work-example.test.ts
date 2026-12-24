import { describe, expect, it } from 'bun:test';
import { testUuid } from 'dmg-core/testing';
import { type WorkExample, WorkExamples } from './work-example';

const [ANNA, BORIS] = [testUuid(1), testUuid(2)];
const [SITE, SHOP] = [testUuid('site'), testUuid('shop')];
const AT = Date.UTC(2027, 0, 11, 9);
const MINUTE = 60_000;

const minimal: WorkExample = {
  workId: testUuid('w-1'),
  person: BORIS,
  at: AT,
  minutes: 40,
  topic: 'Форма заказа',
  phrase: 'Форма отправляет заказ',
};
const project = (work: WorkExample[], projectId = SITE) => ({
  projectId,
  name: 'Сайт',
  people: [ANNA, BORIS],
  // Первые две начинали, третью — нет.
  stages: [true, true, false],
  work,
});

describe('WorkExamples: пример → запись работы', () => {
  it('только обязательное — один ход с репликой человека, без стадии', () => {
    const [work] = new WorkExamples([project([minimal])]).works;

    expect(work?.details()).toMatchObject({
      workId: minimal.workId,
      projectId: SITE,
      personId: BORIS,
      agent: 'claude-code',
      startedAt: AT,
      endedAt: AT + 40 * MINUTE,
      recordedAt: AT + 40 * MINUTE,
      text: { topic: 'Форма заказа', phrase: 'Форма отправляет заказ' },
      cut: [],
      stage: undefined,
      hiddenAt: undefined,
    });
    expect(work?.replies()).toEqual([
      { from: AT, to: AT + 15 * MINUTE, remote: false },
    ]);
  });

  it('затор и стадия — как названы; записи нескольких проектов — все', () => {
    const second = {
      ...minimal,
      workId: testUuid('w-2'),
      blocker: 'Нет ключа почты',
      stage: 2,
    };
    const third = { ...minimal, workId: testUuid('w-3') };

    const { works } = new WorkExamples([
      project([minimal, second]),
      project([third], SHOP),
    ]);

    expect(works.map(({ projectId }) => projectId)).toEqual([SITE, SITE, SHOP]);
    expect(works[1]?.details()).toMatchObject({
      stage: 2,
      text: { blocker: 'Нет ключа почты' },
    });
  });

  it.each<[string, object, RegExp]>([
    ['поля нет', { phrase: undefined }, /«Сайт»: phrase —/],
    ['поле лишнее', { hours: 2 }, /«Сайт»: hours —/],
    ['тема пустая', { topic: ' ' }, /topic —/],
    ['uuid не тот', { workId: 'w-1' }, /workId —/],
    ['минуты отрицательные', { minutes: -1 }, /minutes —/],
    ['минуты дробные', { minutes: 0.5 }, /minutes —/],
    ['человек не в компании', { person: testUuid(9) }, /person —/],
    ['стадии нет в плане', { stage: 4 }, /stage — такой стадии/],
    ['стадию не начинали', { stage: 3 }, /stage — .*не начинали/],
    ['тема длиннее, чем у сервиса', { topic: 'т'.repeat(61) }, /topic —/],
    ['фраза длиннее', { phrase: 'ф'.repeat(201) }, /phrase —/],
    ['затор длиннее', { blocker: 'з'.repeat(201) }, /blocker —/],
    ['пробелы двойные', { phrase: 'Форма  отправляет' }, /phrase —/],
    ['стадия нулевая', { stage: 0 }, /stage —/],
  ])('%s — исключение с именем проекта и полем', (_, broken, message) => {
    const work = { ...minimal, ...broken } as WorkExample;
    const read = () => new WorkExamples([project([work])]);

    expect(read).toThrow(message);
    expect(read).toThrow('open-polis: негодный пример записи');
  });

  it('слова у самого предела сервиса — как названы', () => {
    const words = {
      topic: 'т'.repeat(60),
      phrase: 'ф'.repeat(200),
      blocker: 'з'.repeat(200),
    };

    const [work] = new WorkExamples([project([{ ...minimal, ...words }])])
      .works;

    expect(work?.details().text).toEqual(words);
  });

  it('workId занят записью другого проекта — отказ', () => {
    const twice = () =>
      new WorkExamples([project([minimal]), project([minimal], SHOP)]);

    expect(twice).toThrow(/workId —/);
  });
});
