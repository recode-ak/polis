import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import { type CreateWork, WorkAr } from './work.ar';

const T0 = Date.UTC(2027, 0, 11, 9);
const MINUTE = 60_000;
const text = {
  topic: 'Вход на сайт',
  phrase: 'Войти снова можно',
  blocker: 'Ждём адрес',
  details: 'Искали, где терялся адрес',
};
const input: CreateWork = {
  uuid: testUuid('work'),
  sessionId: testUuid('session'),
  personId: testUuid('ann'),
  projectId: testUuid('project'),
  agent: 'claude-code',
  // Порядок ходов — не по концу: второй кончился раньше первого.
  turns: [
    { startedAt: T0, endedAt: T0 + 9 * MINUTE, reply: 'human' },
    { startedAt: T0 + MINUTE, endedAt: T0 + 2 * MINUTE },
  ],
  parsedAt: T0 + 30 * MINUTE,
  model: 'm-1',
  text,
  cut: [{ what: 'token', count: 1 }],
  // У прежнего труда номер стадии остаётся: он лежит в хранилище.
  stage: 3,
};
const create = (part: Partial<CreateWork> = {}) =>
  expectOk(WorkAr.create({ ...input, ...part }, T0 + 60 * MINUTE));

describe('WorkAr', () => {
  it('запись хранит всё, что отдали «Артефакты»', () => {
    expect(create().snapshot()).toEqual({
      ...input,
      version: 0,
      createdAt: T0 + 60 * MINUTE,
      updatedAt: T0 + 60 * MINUTE,
    });
  });

  it('в списке — от первого хода до самого позднего конца, без подробностей и ходов', () => {
    const { details: _, ...shown } = text;
    expect(create().summary()).toEqual({
      workId: input.uuid,
      personId: input.personId,
      agent: 'claude-code',
      startedAt: T0,
      endedAt: T0 + 9 * MINUTE,
      text: shown,
      cut: [{ what: 'token', count: 1 }],
      recordedAt: T0 + 60 * MINUTE,
      hiddenAt: undefined,
    });
    expect(create({ text: undefined }).summary().text).toBeUndefined();
  });

  it('тема сравнивается, как имена; без текста — ни о чём', () => {
    expect(create().isAbout(' вход  НА сайт')).toBe(true);
    expect(create().isAbout('Вход')).toBe(false);
    expect(create({ text: undefined }).isAbout('')).toBe(false);
  });

  it('время занято с первого хода до конца последнего часа человека', () => {
    const [first, last] = [
      { startedAt: T0, endedAt: T0 + MINUTE },
      {
        startedAt: T0 + 5 * MINUTE,
        endedAt: T0 + 6 * MINUTE,
        reply: 'human' as const,
      },
    ];
    const busy = create({ turns: [last, first] }).busy;
    expect(busy).toEqual({ from: T0, to: T0 + 20 * MINUTE });
    const alone = create({ turns: [{ ...last, onlyReply: true }] }).busy;
    expect(alone.to).toBe(T0 + 6 * MINUTE);
  });

  it('чья запись, знает она сама', () => {
    expect(create().isBy(input.personId)).toBe(true);
    expect(create().isBy(testUuid('oleg'))).toBe(false);
  });
});

describe('WorkAr: скрыть', () => {
  it('текста нет нигде, время и след остаются; второй раз — без перемен', () => {
    const work = create();
    const before = work.snapshot();
    expectOk(work.hide(T0 + 90 * MINUTE));
    const { text: _, ...rest } = before;
    expect(work.snapshot()).toEqual({
      ...rest,
      hiddenAt: T0 + 90 * MINUTE,
      updatedAt: T0 + 90 * MINUTE,
      version: 1,
    });
    expect(work.summary()).toMatchObject({ hiddenAt: T0 + 90 * MINUTE });
    expect(work.isAbout(text.topic)).toBe(false);
    expectOk(work.hide(T0 + 95 * MINUTE));
    expect(work.version).toBe(1);
  });
});

describe('WorkAr: поправка времени', () => {
  const [first, second] = input.turns as [
    CreateWork['turns'][number],
    CreateWork['turns'][number],
  ];

  it('меняются только ходы, и видно когда; те же ходы — без перемен', () => {
    const work = create({ turns: [{ ...first, onlyReply: true }, second] });
    const before = work.snapshot();
    const at = T0 + 90 * MINUTE;
    expectOk(work.retimed(input.turns, at));
    expect(work.snapshot()).toEqual({
      ...before,
      turns: input.turns,
      retimedAt: at,
      updatedAt: at,
      version: 1,
    });
    expectOk(work.retimed(input.turns, at + 1));
    expect(work.version).toBe(1);
    const ended = { ...first, nextReplyAt: T0 + 3 * MINUTE };
    expectOk(work.retimed([ended, second], at + 2));
    expect(work.snapshot().turns[0]).toEqual(ended);
  });
});
