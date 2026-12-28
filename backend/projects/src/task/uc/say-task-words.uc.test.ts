import { beforeEach, describe, expect, it } from 'bun:test';
import { type Caller, type Identified, SystemCaller } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import {
  ALIEN,
  as,
  fromApp,
  GULNARA,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  T0,
  T1,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { ALONE, AppTaskUcStand, BEHIND } from './app-task-uc.fixture';
import { EraseTaskWordsUc } from './erase-task-words.uc';
import { SayTaskWordsUc } from './say-task-words.uc';
import { TASK } from './task-uc.fixture';

// Сказать, исправить и стереть слова закрытой задачи: право у них одно.

let stand: AppTaskUcStand;
beforeEach(() => {
  stand = new AppTaskUcStand();
});

type Who = Caller<Identified>;
const TEXT = 'Приняли с правками';
/** Из другого приложения: чьё оно, эти операции не спрашивают. */
const elsewhere = fromApp('u7-dev');
const say = (who: Who, text = TEXT) =>
  new SayTaskWordsUc(stand.deps, stand.module).handle(
    { taskId: TASK, text },
    who,
    elsewhere,
  );
const erase = (who: Who) =>
  new EraseTaskWordsUc(stand.deps, stand.module).handle(
    { taskId: TASK },
    who,
    elsewhere,
  );
const closed = () => stand.tasks.restoredOrThrow(TASK).details().closed;

/** Закрыл Олег в T0, если не сказано иное, и сказал «Приняли». */
const seedDone = (by = OLEG, personIds?: readonly string[]) =>
  stand.seedTask(personIds ? { personIds } : {}, (task) =>
    task.complete(by, T0, undefined, 'Приняли'),
  );
const said = { text: 'Приняли', at: T0 };

const BOTH = [
  ['sayTaskWords', (who: Who) => say(who)],
  ['eraseTaskWords', (who: Who) => erase(who)],
] as const;

describe('SayTaskWordsUc', () => {
  it('исправил: новое рядом с прежним; ни события, ни вопроса о полисе', async () => {
    seedDone();
    expect(expectOk(await say(as(OLEG)))).toEqual({});
    expect(closed()).toEqual({
      ...{ by: OLEG, at: T0 },
      words: { text: TEXT, at: T1, previous: [said] },
    });
    expect(stand.ctx.published).toEqual([]);
    expect(stand.polis.received).toEqual([]);
  });

  it('закрыл без слов — сказал потом; после стирания — заново', async () => {
    stand.seedTask({}, (task) => task.complete(OLEG, T0));
    const once = { by: OLEG, at: T0, words: { text: TEXT, at: T1 } };
    expectOk(await say(as(OLEG)));
    expect(closed()).toEqual(once);

    expectOk(await erase(as(OLEG)));
    expectOk(await say(as(OLEG)));
    expect(closed()).toEqual(once);
  });

  it('тот же текст, и с пробелом по краю, — TASK_NOTHING_CHANGED', async () => {
    seedDone();
    for (const text of ['Приняли', ' Приняли\n']) {
      expectErr(await say(as(OLEG), text), 'TASK_NOTHING_CHANGED');
    }
    stand.expectNothingWritten();
  });

  it('пустой текст — INPUT_VALIDATION, слова прежние', async () => {
    seedDone();
    expectErr(await say(as(OLEG), ' \n'), 'INPUT_VALIDATION');
    stand.expectNothingWritten();
  });
});

describe('EraseTaskWordsUc', () => {
  it('стёр: ни слов, ни прежних — только когда; события нет', async () => {
    seedDone();
    expectOk(await say(as(OLEG)));
    expect(expectOk(await erase(as(OLEG)))).toEqual({});
    expect(closed()).toEqual({ by: OLEG, at: T0, wordsErasedAt: T1 });
    expect(JSON.stringify(stand.tasks.saved.at(-1))).not.toContain('Приняли');
    expect(stand.ctx.published).toEqual([]);
  });

  it('стирать нечего — успех, прежнее время стирания цело', async () => {
    stand.seedTask({}, (task) => task.complete(OLEG, T0));
    expectOk(await erase(as(OLEG)));
    expect(closed()).toEqual({ by: OLEG, at: T0 });

    const acts = [
      (task: ReturnType<typeof seedDone>) =>
        task.complete(OLEG, T0, undefined, 'Приняли'),
      (task: ReturnType<typeof seedDone>) => task.eraseWords(T0),
    ];
    stand.seedTask({}, ...acts);
    expectOk(await erase(as(OLEG)));
    expect(closed()).toEqual({ by: OLEG, at: T0, wordsErasedAt: T0 });
  });
});

describe.each(BOTH)('%s: кому можно', (_, act) => {
  it('закрыл организатор — только ему: ни исполнителю, ни автору, ни другим', async () => {
    seedDone(MARAT);
    for (const by of [OLEG, VERA, LEADER, ALIEN]) {
      expectErr(await act(as(by)), 'ACCESS_DENIED');
    }
    stand.expectNothingWritten();
    expectOk(await act(as(MARAT)));
  });

  it('закрыл исполнитель — организатору нельзя', async () => {
    seedDone();
    expectErr(await act(as(LEADER)), 'ACCESS_DENIED');
    stand.expectNothingWritten();
  });

  it('полис закрыт, а закрывший ушёл — всё равно можно', async () => {
    seedDone(GULNARA, [GULNARA]);
    stand.gone(GULNARA);
    stand.shut.add(POLIS);
    expectOk(await act(as(GULNARA)));
  });

  it('без человека — ACCESS_DENIED; приложение за человеком — можно', async () => {
    seedDone();
    expectErr(await act(ALONE), 'ACCESS_DENIED');
    const from = { module: 'lessons', kind: 'job', name: 'sync' } as const;
    const behindOther = new SystemCaller<Identified>(from, as(MARAT));
    expectErr(await act(behindOther), 'ACCESS_DENIED');
    stand.expectNothingWritten();
    expectOk(await act(BEHIND));
  });
});

describe.each(BOTH)('%s: над чем', (_, act) => {
  it('нет задачи — TASK_NOT_FOUND', async () => {
    const { payload } = expectErr(await act(as(OLEG)), 'TASK_NOT_FOUND');
    expect(payload).toEqual({ taskId: TASK });
  });

  it('не выполнена — TASK_NOT_DONE раньше права: и чужому, и своему', async () => {
    const seeds = [
      ['active', () => stand.seedTask()],
      ['cancelled', () => stand.seedTask({}, (t) => t.cancel('Нет', VERA, T0))],
      ['declined', () => stand.seedTask({}, (t) => t.decline('Нет', OLEG, T0))],
      [
        'became',
        () => stand.seedTask({}, (t) => t.become(testUuid('g'), LEADER, T0)),
      ],
      ['open', () => stand.seedApp()],
      ['done', () => stand.seedApp({}, (task) => task.close('done', T0))],
    ] as const;
    for (const [state, seed] of seeds) {
      seed();
      for (const by of [OLEG, ALIEN]) {
        const { payload } = expectErr(await act(as(by)), 'TASK_NOT_DONE');
        expect(payload).toEqual({ state });
      }
    }
    stand.expectNothingWritten();
  });
});
