import { describe, expect, it } from 'bun:test';
import { TaskNoticeEvents } from '@polis/domain/projects/contract';
import { ok } from 'dmg-core';
import {
  TaskRefusedNotificationDef,
  TaskScreenDef,
  tasksChatViews,
} from '../index';
import {
  dec,
  down,
  IVAN,
  inDecember,
  offered,
  PETR,
  type Task,
  VERA,
} from '../tasks-ui.fixture';
import { about, journal, place, silent, stub } from './notices.fixture';
import { TaskRefusedNotificationCode } from './task-refused.ncode';

inDecember();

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
    if (!loaded.ok) return 'отказ';
    return loaded.value
      ? {
          text: tasksChatViews
            .notification(TaskRefusedNotificationDef)
            .text(loaded.value),
          links: code.links(loaded.value, payload),
        }
      : 'не нужно';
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

  it('свой отказ, уже закрыта или взята, назвали снова — не нужно', async () => {
    const taken = {
      state: 'active',
      assignee: { person: IVAN, how: 'taken', at: dec(26), left: false },
    };

    expect(await say(refused({}, VERA), VERA)).toBe('не нужно');
    expect(await say(refused({ state: 'done', closed: { at: dec(26) } }))).toBe(
      'не нужно',
    );
    expect(await say(refused(taken))).toBe('не нужно');
    expect(await say(offered('а'))).toBe('не нужно');
    expect(await say(refused({}, VERA))).toBe('не нужно');
  });

  it('polis молчит — отказ', async () => {
    expect(await say(refused(), PETR, stub(silent()))).toBe('отказ');
  });

  it('журнал: ненужное — молча, отказ — предупреждение', async () => {
    const task = offered('а');
    const payload = {
      ...about(task),
      personId: PETR.personId,
      authorId: VERA.personId,
    };
    const event = TaskNoticeEvents.refused;

    expect(await journal(event, payload, ok(task))).toEqual({
      end: 'skipped',
      levels: [],
    });
    expect(await journal(event, payload, down())).toEqual({
      end: 'refused',
      levels: ['warn'],
    });
  });
});
