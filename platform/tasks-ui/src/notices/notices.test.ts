import { describe, expect, it } from 'bun:test';
import {
  ExternalGetTaskUcDef,
  TaskErrors,
} from '@polis/domain/projects/contract';
import { CoreErrors, ok, type Result } from 'dmg-core';
import { MemoryLogger } from 'dmg-core/testing';
import { ReadStub } from 'dmg-ui/testing';
import {
  MyTasksScreenDef,
  TaskKindSocketDef,
  TaskOpenedNotificationDef,
  TaskRefusedNotificationDef,
  TaskScreenDef,
  TaskSettledNotificationDef,
  tasksChatViews,
} from '../index';
import {
  APP,
  appTask,
  dec,
  errand,
  IVAN,
  inDecember,
  KIND,
  offered,
  PETR,
  POLIS,
  said,
  type Task,
  VERA,
} from '../tasks-ui.fixture';
import { TaskOpenedNotificationCode } from './task-opened.ncode';
import { TaskRefusedNotificationCode } from './task-refused.ncode';
import { TaskSettledNotificationCode } from './task-settled.ncode';

inDecember();

const place = { locale: 'ru-RU', timeZone: 'Asia/Oral' };
const silent = () =>
  CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'projects' });

const about = (task: Task) => ({
  app: APP,
  taskId: task.taskId,
  polisId: POLIS.polisId,
});

const stub = (answer: Result<Task, never> | ReturnType<typeof silent>) =>
  new ReadStub().answer(ExternalGetTaskUcDef, answer);

describe('«Новая задача»', () => {
  const log = new MemoryLogger();
  const code = new TaskOpenedNotificationCode(log);
  const say = async (task: Task, from = stub(ok(task)), over: object = {}) => {
    const payload = {
      ...about(task),
      personId: IVAN.personId,
      ...(task.app
        ? { kind: task.app.kind, key: task.app.key, refs: task.app.refs }
        : {}),
    };
    const loaded = await code.load({
      ...from.notificationContext({ payload, place }),
      ...over,
    });
    return {
      loaded,
      text: loaded.ok
        ? tasksChatViews
            .notification(TaskOpenedNotificationDef)
            .text(loaded.value)
        : undefined,
      links: loaded.ok ? code.links(loaded.value, payload) : [],
    };
  };

  it('поручение: что, от кого, срок; ссылка — на него', async () => {
    const task = errand('Позвонить', { due: '2026-12-30' });
    const { text, links } = await say(task);

    expect(text).toBe('Новая задача: Позвонить\nОт кого: Вера\nСрок: 30 дек.');
    expect(links).toEqual([TaskScreenDef.at({ taskId: task.taskId })]);
  });

  it('поручение списку: сказано, что сделает один', async () => {
    expect((await say(offered('Позвонить'))).text).toBe(
      'Новая задача: Позвонить\nОт кого: Вера\nПредложено нескольким — сделает тот, кто возьмёт.',
    );
  });

  it('предлагали нескольким, а он уже взял — о прочих ни слова', async () => {
    const task = offered('а', {
      state: 'active',
      assignee: { person: IVAN, how: 'taken', at: dec(25), left: false },
    });

    expect((await say(task)).text).toBe('Новая задача: а\nОт кого: Вера');
  });

  it('список из одного — без слов о нескольких', async () => {
    const task = offered('а', { people: [{ person: IVAN, left: false }] });

    expect((await say(task)).text).not.toContain('нескольким');
  });

  const shown = (notice?: string) => ({
    plug: 'waterTask',
    key: KIND,
    texts: { title: 'Полей грядку', ...(notice ? { notice } : {}) },
    variants: [],
    given: { key: 'укроп', refs: {}, since: dec(24) },
    take: {},
    data: {},
  });

  it('задача приложения: строка карточки, ссылка — в «На мне» на неё', async () => {
    const task = appTask('укроп');
    const from = stub(ok(task)).answerShow(
      TaskKindSocketDef,
      KIND,
      shown('полей «укроп»'),
    );
    const { text, links } = await say(task, from);

    expect(text).toBe('Новая задача: полей «укроп»');
    expect(links).toEqual([MyTasksScreenDef.at({ task: task.taskId })]);
    expect(from.shown).toEqual([
      {
        socket: 'taskKind',
        key: KIND,
        given: { key: 'укроп', refs: { bed: 'укроп' }, since: dec(24) },
      },
    ]);
  });

  it('строки уведомления нет — первая строка карточки; карточки нет — название', async () => {
    const task = appTask('укроп');
    const from = stub(ok(task)).answerShow(TaskKindSocketDef, KIND, shown());

    expect((await say(task, from)).text).toBe('Новая задача: Полей грядку');
    expect((await say(task)).text).toBe('Новая задача: укроп');
  });

  it('карточка упала — уведомление есть, причина в логе', async () => {
    const plugs = {
      keys: () => [KIND],
      show: async () => {
        throw new Error('грядка не ответила');
      },
    };
    const { text } = await say(appTask('укроп'), undefined, { plugs });

    expect(text).toBe('Новая задача: укроп');
    expect(JSON.stringify(log.records)).toContain('грядка не ответила');
  });

  it.each([
    ['закрыта', errand('а', { state: 'done', closed: { at: dec(25) } })],
    [
      'взял другой',
      offered('а', {
        state: 'active',
        assignee: { person: PETR, how: 'taken', at: dec(25), left: false },
      }),
    ],
    [
      'из списка убрали',
      offered('а', { people: [{ person: PETR, left: false }] }),
    ],
    [
      'уже отказался',
      offered('а', {
        people: [{ person: IVAN, left: false, declinedAt: dec(25) }],
      }),
    ],
  ])('пока весть шла — %s: не слать', async (_, task) => {
    expect((await say(task)).loaded.ok).toBe(false);
  });

  it('карточке нечего решать, задачи нет — не слать', async () => {
    const task = appTask('укроп');
    const empty = stub(ok(task)).answerShow(TaskKindSocketDef, KIND, undefined);
    const gone = new ReadStub().answer(
      ExternalGetTaskUcDef,
      TaskErrors.NOT_FOUND.err({ taskId: task.taskId }),
    );

    expect((await say(task, empty)).loaded.ok).toBe(false);
    expect((await say(task, gone)).loaded.ok).toBe(false);
  });

  it('polis не ответил — сказать без слов о задаче, но со ссылкой', async () => {
    const task = errand('а');
    const { text, links } = await say(task, stub(silent()));

    expect(text).toBe('Новая задача.');
    expect(links).toEqual([TaskScreenDef.at({ taskId: task.taskId })]);
  });
});

describe('автору: задача закрыта', () => {
  const code = new TaskSettledNotificationCode();
  const say = async (
    task: Task,
    outcome = task.state,
    from = stub(ok(task)),
  ) => {
    const payload = { ...about(task), outcome, authorId: VERA.personId };
    const loaded = await code.load(
      from.notificationContext({ payload, place }),
    );
    return loaded.ok
      ? {
          text: tasksChatViews
            .notification(TaskSettledNotificationDef)
            .text(loaded.value),
          links: code.links(loaded.value, payload),
        }
      : undefined;
  };
  const closed = (state: string, over = {}) =>
    errand('Позвонить', { state, closed: { at: dec(25), by: IVAN, ...over } });

  it('выполнено: что и кто', async () => {
    const task = closed('done');

    expect(await say(task)).toEqual({
      text: 'Выполнено: Позвонить\nКто: Иван',
      links: [TaskScreenDef.at({ taskId: task.taskId })],
    });
  });

  it('выполнено со словами: ещё и что сделано', async () => {
    const heard = await say(closed('done', { words: said('Ждут во вторник') }));

    expect(heard?.text).toBe(
      'Выполнено: Позвонить\nКто: Иван\nСделано: Ждут во вторник',
    );
  });

  it('длинные слова обрезаны, как причина', async () => {
    const heard = await say(closed('done', { words: said('ю'.repeat(4000)) }));

    expect(heard?.text).toEndWith(`\nСделано: ${'ю'.repeat(999)}…`);
  });

  it('слова стёрли, пока весть шла, — о них ни слова', async () => {
    const heard = await say(closed('done', { wordsErasedAt: dec(26) }));

    expect(heard?.text).toBe('Выполнено: Позвонить\nКто: Иван');
  });

  it('отказались: что, кто и почему', async () => {
    const heard = await say(closed('declined', { reason: said('нет машины') }));

    expect(heard?.text).toBe(
      'Отказались: Позвонить\nКто: Иван\nПричина: нет машины',
    );
  });

  it('закрыл сам автор, иной исход, polis молчит — не слать', async () => {
    expect(await say(closed('done', { by: VERA }))).toBeUndefined();
    expect(await say(closed('cancelled'))).toBeUndefined();
    expect(await say(closed('became'))).toBeUndefined();
    expect(await say(closed('done'), 'done', stub(silent()))).toBeUndefined();
  });
});

describe('автору: отказался один из списка', () => {
  const code = new TaskRefusedNotificationCode();
  const say = async (task: Task, who = PETR, from = stub(ok(task))) => {
    const payload = {
      ...about(task),
      personId: who.personId,
      authorId: VERA.personId,
    };
    const loaded = await code.load(
      from.notificationContext({ payload, place }),
    );
    return loaded.ok
      ? {
          text: tasksChatViews
            .notification(TaskRefusedNotificationDef)
            .text(loaded.value),
          links: code.links(loaded.value, payload),
        }
      : undefined;
  };
  const refused = (over: Partial<Task> = {}, who = PETR) =>
    offered('Купить краску', {
      people: [
        { person: IVAN, left: false },
        { person: who, left: false, declinedAt: dec(25) },
      ],
      ...over,
    });

  it('кто отказался, задача ждёт', async () => {
    const task = refused();

    expect(await say(task)).toEqual({
      text: 'Отказ: Купить краску\nКто: Пётр\nЗадача ждёт остальных.',
      links: [TaskScreenDef.at({ taskId: task.taskId })],
    });
  });

  it('свой отказ, уже закрыта или взята, назвали снова, polis молчит — не слать', async () => {
    const taken = {
      state: 'active',
      assignee: { person: IVAN, how: 'taken', at: dec(26), left: false },
    };

    expect(await say(refused({}, VERA), VERA)).toBeUndefined();
    expect(
      await say(refused({ state: 'done', closed: { at: dec(26) } })),
    ).toBeUndefined();
    expect(await say(refused(taken))).toBeUndefined();
    expect(await say(offered('а'))).toBeUndefined();
    expect(await say(refused({}, VERA))).toBeUndefined();
    expect(await say(refused(), PETR, stub(silent()))).toBeUndefined();
  });
});
