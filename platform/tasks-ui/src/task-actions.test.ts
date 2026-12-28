import { describe, expect, it } from 'bun:test';
import { taskActions } from './task-actions';
import {
  appTask,
  dec,
  errand,
  IVAN,
  offered,
  PETR,
  type Task,
  VERA,
} from './tasks-ui.fixture';

const NOTHING = {
  take: false,
  complete: false,
  decline: false,
  declineCloses: false,
  cancel: false,
};

const can = (task: Task, { personId } = IVAN) => taskActions(task, personId);

describe('Что можно сделать с поручением', () => {
  it('исполнитель — выполнить или отказаться, и отказ закроет', () => {
    expect(can(errand('а'))).toEqual({
      ...NOTHING,
      complete: true,
      decline: true,
      declineCloses: true,
    });
  });

  it('названный в списке — взять или отказаться, задача ждёт других', () => {
    expect(can(offered('а'))).toEqual({
      ...NOTHING,
      take: true,
      decline: true,
    });
  });

  it('последний в списке — его отказ закроет', () => {
    const people = [
      { person: IVAN, left: false },
      { person: PETR, left: false, declinedAt: dec(21) },
    ];

    expect(can(offered('а', { people })).declineCloses).toBe(true);
  });

  it('автор — отменить; закроет ли чужой отказ, его не касается', () => {
    expect(can(errand('а'), VERA)).toEqual({ ...NOTHING, cancel: true });
  });

  it.each([
    ['закрыта', errand('а', { closed: { at: dec(28) } })],
    ['открыло приложение', appTask('а')],
    [
      'он ушёл из полиса',
      errand('а', {
        assignee: { person: IVAN, how: 'taken', at: dec(20), left: true },
      }),
    ],
    [
      'он уже отказался',
      offered('а', {
        people: [
          { person: IVAN, left: false, declinedAt: dec(21) },
          { person: PETR, left: false },
        ],
      }),
    ],
  ])('%s — ничего', (_, task) => {
    expect(can(task)).toEqual(NOTHING);
  });

  it('кто смотрит, неизвестно — ничего', () => {
    expect(taskActions(errand('а'), undefined)).toEqual(NOTHING);
  });
});
