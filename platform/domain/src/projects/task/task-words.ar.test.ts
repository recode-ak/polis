import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import * as v from 'valibot';
import { TaskAr } from './task.ar';
import { TaskState } from './task.state';

// Слова закрытой задачи: их говорит закрывший, а в истории их нет.

const ID = testUuid('task');
const POLIS = testUuid('polis');
const [ANNA, VERA] = [testUuid('anna'), testUuid('vera')];
const [T0, T1, T2, T3] = [28, 29, 30, 31].map((day) =>
  Date.UTC(2026, 11, day),
) as [number, number, number, number];
const words = 'Позвонила,\nмакет приняли';

const opened = () => {
  const content = { polisId: POLIS, text: 'Позвонить', assigneeId: VERA };
  return expectOk(TaskAr.create({ uuid: ID, ...content }, ANNA, T0));
};
/** Выполнена в T1; события закрытия уже ушли. */
const done = (said?: string) => {
  const task = opened();
  expectOk(task.complete(VERA, T1, undefined, said));
  return TaskAr.restore(task.snapshot());
};
const byApp = () => {
  const about = { kind: 'joinRequest', key: 'g1', refs: {} };
  const content = { polisId: POLIS, text: 'Заявка', personIds: [VERA] };
  const input = { uuid: ID, ...about, ...content };
  return expectOk(TaskAr.createByApp(input, 'open-school', T0));
};
const closedOf = (task: TaskAr) => task.details().closed;

describe('TaskAr.complete со словами', () => {
  it('слова — с днём закрытия, в задаче и в ответах; в событии их нет', () => {
    const task = TaskAr.restore(opened().snapshot());
    expectOk(task.complete(VERA, T1, undefined, words));

    const said = { by: VERA, at: T1, words: { text: words, at: T1 } };
    expect(task.snapshot().closed).toStrictEqual({ record: 2, ...said });
    expect(closedOf(task)).toStrictEqual(said);
    expect(task.pullEvents()).toEqual([
      { name: 'projects.task.completed', payload: { no: 2, at: T1, by: VERA } },
    ]);
  });

  it('без слов — поля нет', () => {
    expect(closedOf(done())).toStrictEqual({ by: VERA, at: T1 });
  });
});

describe('TaskAr.sayWords', () => {
  it('закрыли без слов — сказаны впервые, прежних нет', () => {
    const task = done();
    expectOk(task.sayWords(words, T2));
    expect(closedOf(task)).toStrictEqual({
      ...{ by: VERA, at: T1, words: { text: words, at: T2 } },
    });
  });

  it('исправлены дважды — прежние рядом, от старой к новой', () => {
    const task = done(words);
    expectOk(task.sayWords('Приняли', T2));
    expectOk(task.sayWords('Приняли с правками', T3));
    expect(closedOf(task)?.words).toEqual({
      ...{ text: 'Приняли с правками', at: T3 },
      previous: [
        { text: words, at: T1 },
        { text: 'Приняли', at: T2 },
      ],
    });
  });

  it('тот же текст — TASK_NOTHING_CHANGED, задача прежняя', () => {
    const task = done(words);
    const before = task.snapshot();
    expectErr(task.sayWords(words, T2), 'TASK_NOTHING_CHANGED');
    expect(task.snapshot()).toEqual(before);
  });

  it('после стирания — заново: след ушёл, стёртые не вернулись', () => {
    const task = done(words);
    expectOk(task.eraseWords(T2));
    expectOk(task.sayWords('Приняли', T3));
    expect(closedOf(task)).toStrictEqual({
      ...{ by: VERA, at: T1, words: { text: 'Приняли', at: T3 } },
    });
  });
});

describe('TaskAr.eraseWords', () => {
  it('нет ни слов, ни прежних редакций; осталось, когда стёрли', () => {
    const task = done(words);
    expectOk(task.sayWords('Приняли', T2));
    expectOk(task.eraseWords(T3));
    const left = { by: VERA, at: T1, wordsErasedAt: T3 };
    expect(closedOf(task)).toStrictEqual(left);
    expect(task.snapshot().closed).toStrictEqual({ record: 2, ...left });
  });

  it('стирать нечего — успех без перемены: ни версии, ни нового времени', () => {
    const erased = done(words);
    expectOk(erased.eraseWords(T2));
    for (const task of [done(), erased]) {
      const before = task.snapshot();
      expectOk(task.eraseWords(T3));
      expect(task.snapshot()).toEqual(before);
    }
  });
});

describe('слова и история', () => {
  it('сказать, исправить и стереть — без событий, номер записи прежний', () => {
    const task = done();
    for (const act of [
      () => task.sayWords(words, T2),
      () => task.sayWords('Приняли', T2),
      () => task.eraseWords(T3),
    ]) {
      expectOk(act());
      expect(task.pullEvents()).toEqual([]);
      expect(task.snapshot().lastRecord).toBe(2);
    }
  });
});

describe('слова — только у выполненной человеком', () => {
  const became = opened();
  expectOk(became.become(testUuid('goal'), ANNA, T1));
  const cancelled = opened();
  expectOk(cancelled.cancel('Не нужно', ANNA, T1));
  const declined = opened();
  expectOk(declined.decline('Некогда', VERA, T1));
  const settled = byApp();
  expectOk(settled.close('done', T1));

  it.each([
    ['открыта', opened(), 'active'],
    ['отменена', cancelled, 'cancelled'],
    ['отклонена', declined, 'declined'],
    ['стала целью', became, 'became'],
    ['открыта приложением', byApp(), 'open'],
    ['закрыта приложением', settled, 'done'],
  ] as const)('%s — TASK_NOT_DONE, задача прежняя', (_, task, state) => {
    const before = task.snapshot();
    for (const res of [
      ...[task.ensureDone(), task.sayWords(words, T2), task.eraseWords(T2)],
    ]) {
      expect(expectErr(res, 'TASK_NOT_DONE').payload).toEqual({ state });
    }
    expect(task.snapshot()).toEqual(before);
  });

  it('выполнена человеком — можно; закрыл её он, а не исполнитель', () => {
    const task = opened();
    expectOk(task.complete(ANNA, T1));
    expectOk(task.ensureDone());
    expect([ANNA, VERA].map((id) => task.isClosedBy(id))).toEqual([
      ...[true, false],
    ]);
  });
});

describe('TaskState: слова в записи', () => {
  const read = (row: unknown) => v.safeParse(TaskState, row).success;
  const row = (task: TaskAr, more: object) => {
    const state = task.snapshot();
    return { ...state, closed: { ...state.closed, ...more } };
  };
  const said = { words: { text: words, at: T1 } };
  const erased = { wordsErasedAt: T2 };

  it('прежняя запись, со словами и со следом стёртых — читаются', () => {
    for (const more of [{}, said, erased]) {
      expect(read(row(done(), more))).toBe(true);
    }
  });

  it('слова вместе со следом стёртых — отказ', () => {
    expect(read(row(done(), { ...said, ...erased }))).toBe(false);
  });

  it('слова или их след у отменённой и у закрытой приложением — отказ', () => {
    const cancelled = opened();
    expectOk(cancelled.cancel('Не нужно', ANNA, T1));
    const settled = byApp();
    expectOk(settled.close('done', T1));
    for (const task of [cancelled, settled]) {
      expect(read(row(task, {}))).toBe(true);
      expect(read(row(task, said))).toBe(false);
      expect(read(row(task, erased))).toBe(false);
    }
  });
});
