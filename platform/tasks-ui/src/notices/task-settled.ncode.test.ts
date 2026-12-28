import { describe, expect, it } from 'bun:test';
import { TaskNoticeEvents } from '@polis/domain/projects/contract';
import { ok } from 'dmg-core';
import {
  TaskScreenDef,
  TaskSettledNotificationDef,
  tasksChatViews,
} from '../index';
import {
  dec,
  down,
  errand,
  IVAN,
  inDecember,
  said,
  type Task,
  VERA,
} from '../tasks-ui.fixture';
import { about, journal, place, silent, stub } from './notices.fixture';
import { TaskSettledNotificationCode } from './task-settled.ncode';

inDecember();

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
    if (!loaded.ok) return 'отказ';
    return loaded.value
      ? {
          text: tasksChatViews
            .notification(TaskSettledNotificationDef)
            .text(loaded.value),
          links: code.links(loaded.value, payload),
        }
      : 'не нужно';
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
    const task = closed('done', { words: said('Ждут во вторник') });

    expect(await say(task)).toMatchObject({
      text: 'Выполнено: Позвонить\nКто: Иван\nСделано: Ждут во вторник',
    });
  });

  it('длинные слова обрезаны, как причина', async () => {
    const task = closed('done', { words: said('ю'.repeat(4000)) });

    expect(await say(task)).toMatchObject({
      text: `Выполнено: Позвонить\nКто: Иван\nСделано: ${'ю'.repeat(999)}…`,
    });
  });

  it('слова стёрли, пока весть шла, — о них ни слова', async () => {
    const task = closed('done', { wordsErasedAt: dec(26) });

    expect(await say(task)).toMatchObject({
      text: 'Выполнено: Позвонить\nКто: Иван',
    });
  });

  it('отказались: что, кто и почему', async () => {
    const task = closed('declined', { reason: said('нет машины') });

    expect(await say(task)).toMatchObject({
      text: 'Отказались: Позвонить\nКто: Иван\nПричина: нет машины',
    });
  });

  it('закрыл сам автор, иной исход — не нужно', async () => {
    expect(await say(closed('done', { by: VERA }))).toBe('не нужно');
    expect(await say(closed('cancelled'))).toBe('не нужно');
    expect(await say(closed('became'))).toBe('не нужно');
  });

  it('polis молчит — отказ', async () => {
    expect(await say(closed('done'), 'done', stub(silent()))).toBe('отказ');
  });

  it('журнал: ненужное — молча, отказ — предупреждение', async () => {
    const task = closed('cancelled');
    const payload = {
      ...about(task),
      outcome: 'cancelled',
      authorId: VERA.personId,
    };
    const { settled } = TaskNoticeEvents;

    expect(await journal(settled, payload, ok(task))).toEqual({
      end: 'skipped',
      levels: [],
    });
    expect(await journal(settled, payload, down())).toEqual({
      end: 'refused',
      levels: ['warn'],
    });
  });
});
