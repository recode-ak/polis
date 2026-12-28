import { describe, expect, it } from 'bun:test';
import { ExternalListPolisesUcDef } from '@polis/domain/polis/contract';
import { ExternalListAuthoredTasksUcDef } from '@polis/domain/projects/contract';
import { ok } from 'dmg-core';
import {
  AuthoredTasksScreenDef,
  NewTaskScreenDef,
  TaskScreenDef,
} from '../index';
import {
  dec,
  down,
  errand,
  Garden,
  IVAN,
  id,
  inDecember,
  json,
  NOBODYS,
  offered,
  SCHOOL,
  said,
  type Task,
  unknown,
  VERA,
} from '../tasks-ui.fixture';

inDecember();

const open = async (tasks: readonly Task[], page?: number) => {
  const garden = new Garden(VERA);
  garden.kit.ucs.answer(ExternalListAuthoredTasksUcDef, ok([...tasks]));
  return garden.open(
    AuthoredTasksScreenDef.at(page === undefined ? {} : { page }),
  );
};

const closed = (name: string, state: string, day: number, reason?: string) =>
  errand(name, {
    state,
    closed: {
      at: dec(day),
      by: IVAN,
      ...(reason ? { reason: said(reason, day) } : {}),
    },
  });

describe('«Я поручил»', () => {
  it('открытые — давние первыми, потом закрытые — новые первыми; исход и причина', async () => {
    const { look } = await open([
      closed('а', 'done', 10),
      closed('б', 'declined', 12, 'нет машины'),
      closed('в', 'cancelled', 11, 'передумали'),
      offered('г', { since: dec(21) }),
      errand('д', { since: dec(20), due: '2026-12-30' }),
      offered('е', { since: dec(22), vacant: true }),
    ]);

    expect(look()).toEqual({
      text: [
        'Я поручил',
        'Открыто 3, закрыто 3',
        '',
        '1. д — делает Иван, до 30 дек.',
        '2. г — ждёт, кто возьмёт',
        '3. е — делать некому',
        '4. б — отказались: «нет машины»',
        '5. в — отменена: «передумали»',
        '6. а — выполнена',
      ].join('\n'),
      labels: ['1', '2', '3', '4', '5', '6', 'Поставить задачу', 'В начало'],
    });
  });

  it('прочие исходы — тоже словами', async () => {
    const { look } = await open([
      closed('а', 'became', 13),
      closed('б', 'expired', 12),
      closed('в', 'paused', 11),
    ]);

    expect(look().text).toContain(
      '1. а — стала целью\n2. б — истекла\n3. в — закрыта',
    );
  });

  it('по восемь на страницу', async () => {
    const tasks = Array.from({ length: 10 }, (_, i) =>
      errand(`№${i}`, { since: dec(1) + i }),
    );
    const first = await open(tasks);
    const second = await open(tasks, 1);

    expect(first.look().labels).toEqual([
      ...'12345678',
      'След. »',
      'Поставить задачу',
      'В начало',
    ]);
    expect(second.look().text).toContain('1. №8');
    expect(second.look().labels).toContain('« Пред.');
    expect(await first.act('next')).toMatchObject({
      address: json(AuthoredTasksScreenDef.at({ page: 1 })),
    });
  });

  it('поручения чужого и ничьего полиса не видны, не в счёте и не на страницах', async () => {
    const foreign = Array.from({ length: 9 }, (_, i) =>
      errand(`№${i}`, { polis: i % 2 ? SCHOOL : NOBODYS, since: dec(1) }),
    );
    const { look } = await open([
      ...foreign,
      { ...closed('чужая', 'done', 12), polis: SCHOOL },
      errand('своя'),
    ]);

    expect(look()).toEqual({
      text: 'Я поручил\nОткрыто 1, закрыто 0\n\n1. своя — делает Иван',
      labels: ['1', 'Поставить задачу', 'В начало'],
    });
  });

  it('полисы не прочитались — отказ, а не неполный список', async () => {
    const garden = new Garden(VERA);
    garden.kit.ucs
      .answer(ExternalListAuthoredTasksUcDef, ok([errand('а')]))
      .answer(ExternalListPolisesUcDef, down());
    const { look } = await garden.open(AuthoredTasksScreenDef.at({}));

    expect(look().text).toContain('Ответ не пришёл. Попробуй ещё раз.');
  });

  it.each([
    ['listAuthoredTasks', ExternalListAuthoredTasksUcDef],
    ['listPolises', ExternalListPolisesUcDef],
  ])('незнакомый отказ чтения %s — список не открывается', async (_, uc) => {
    const garden = new Garden(VERA);
    garden.kit.ucs
      .answer(ExternalListAuthoredTasksUcDef, ok([errand('а')]))
      .answer(uc, unknown());
    const { look } = await garden.open(AuthoredTasksScreenDef.at({}));

    expect(look().text).toBe('Список сейчас не открывается. Попробуй позже.');
  });

  it('длинные слова обрезаны: восемь строк влезают в сообщение', async () => {
    const tasks = Array.from({ length: 8 }, (_, i) =>
      errand('ю'.repeat(500), {
        taskId: id(`${i}`),
        state: 'cancelled',
        closed: { at: dec(1), reason: said('я'.repeat(4000)) },
      }),
    );

    expect((await open(tasks)).look().text.length).toBeLessThan(2500);
  });

  it('строка открывает поручение, кнопка — новую задачу', async () => {
    const { act } = await open([errand('а')]);

    expect(await act('open', { taskId: id('а') })).toMatchObject({
      address: json(TaskScreenDef.at({ taskId: id('а') })),
    });
    expect(await act('give')).toMatchObject({
      address: json(NewTaskScreenDef.at({})),
    });
  });

  it('пусто и недоступно', async () => {
    const garden = new Garden(VERA);
    garden.kit.ucs.answer(ExternalListAuthoredTasksUcDef, down());
    const silent = await garden.open(AuthoredTasksScreenDef.at({}));

    expect((await open([])).look()).toEqual({
      text: 'Я поручил\n\nПоручений пока нет.',
      labels: ['Поставить задачу', 'В начало'],
    });
    expect(silent.look().text).toContain('Ответ не пришёл. Попробуй ещё раз.');
  });
});
