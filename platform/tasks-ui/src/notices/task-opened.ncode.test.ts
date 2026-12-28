import { describe, expect, it } from 'bun:test';
import {
  ExternalGetTaskUcDef,
  TaskErrors,
  TaskNoticeEvents,
} from '@polis/domain/projects/contract';
import { ok } from 'dmg-core';
import { MemoryLogger } from 'dmg-core/testing';
import { ReadStub } from 'dmg-ui/testing';
import {
  MyTasksScreenDef,
  TaskKindSocketDef,
  TaskOpenedNotificationDef,
  TaskScreenDef,
  tasksChatViews,
} from '../index';
import {
  appTask,
  dec,
  errand,
  IVAN,
  inDecember,
  KIND,
  offered,
  PETR,
  refusal,
  type Task,
} from '../tasks-ui.fixture';
import {
  about,
  journal,
  place,
  refusedAnew,
  silent,
  stub,
} from './notices.fixture';
import { TaskOpenedNotificationCode } from './task-opened.ncode';

inDecember();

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
      text:
        loaded.ok && loaded.value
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
  ])('пока весть шла — %s: не нужно', async (_, task) => {
    expect((await say(task)).loaded).toEqual(ok(undefined));
  });

  it('карточке нечего решать — не нужно', async () => {
    const task = appTask('укроп');
    const empty = stub(ok(task)).answerShow(TaskKindSocketDef, KIND, undefined);

    expect((await say(task, empty)).loaded).toEqual(ok(undefined));
  });

  it('задачи нет — отказ', async () => {
    const task = appTask('укроп');
    const gone = new ReadStub().answer(
      ExternalGetTaskUcDef,
      TaskErrors.NOT_FOUND.err({ taskId: task.taskId }),
    );

    expect((await say(task, gone)).loaded.ok).toBe(false);
  });

  it.each([
    ['не ответил', silent()],
    ['отказал незнакомо', refusedAnew()],
  ])(
    'polis %s — сказать без слов о задаче, но со ссылкой',
    async (_, answer) => {
      const task = errand('а');
      const { text, links } = await say(task, stub(answer));

      expect(text).toBe('Новая задача.');
      expect(links).toEqual([TaskScreenDef.at({ taskId: task.taskId })]);
    },
  );

  it('журнал: ненужное — молча, отказ — предупреждение', async () => {
    const payload = { ...about(errand('а')), personId: IVAN.personId };
    const done = errand('а', { state: 'done', closed: { at: dec(25) } });
    const gone = refusal(TaskErrors.NOT_FOUND.make({ taskId: done.taskId }));
    const { opened } = TaskNoticeEvents;

    expect(await journal(opened, payload, ok(done))).toEqual({
      end: 'skipped',
      levels: [],
    });
    expect(await journal(opened, payload, gone)).toEqual({
      end: 'refused',
      levels: ['warn'],
    });
  });
});
