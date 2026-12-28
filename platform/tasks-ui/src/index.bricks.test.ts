import { describe, expect, it } from 'bun:test';
import {
  ExternalGetParticipantsUcDef,
  ExternalGetPolisUcDef,
  ExternalListPolisesUcDef,
} from '@polis/domain/polis/contract';
import {
  ExternalCompleteTaskUcDef,
  ExternalCreateTaskUcDef,
  ExternalGetTaskUcDef,
  ExternalListPersonTasksUcDef,
  TaskErrors,
} from '@polis/domain/projects/contract';
import { ok } from 'dmg-core';
import { ArchReport, UiScene } from 'dmg-ui/testing/fixtures';
import {
  DEEDS,
  DeedsScreenDef,
  ErrandScreenDef,
  GiveScreenDef,
} from './bricks.fixture';
import {
  appTask,
  dec,
  down,
  errand,
  Garden,
  GardenChat,
  IVAN,
  id,
  inDecember,
  joined,
  listed,
  NOBODYS,
  offered,
  PETR,
  polis,
  refusal,
  SCHOOL,
  said,
  type Task,
  unknown,
  VERA,
} from './tasks-ui.fixture';

// Приложение со своими экранами из одних кирпичей, без заготовки (К1, К4).

inDecember();

const garden = (me = IVAN) => new Garden(me, DEEDS);

const deeds = (tasks: readonly Task[], params: { taskId?: string } = {}) => {
  const own = garden();
  own.kit.ucs.answer(ExternalListPersonTasksUcDef, ok([...tasks]));
  return own.open(DeedsScreenDef.at(params));
};

const opened = (task: Task, me = IVAN) => {
  const own = garden(me);
  own.kit.ucs.answer(ExternalGetTaskUcDef, ok(task));
  return own.open(ErrandScreenDef.at({ taskId: task.taskId }));
};

const FOREIGN = [
  errand('из школы', { polis: SCHOOL }),
  errand('ничья', { polis: NOBODYS }),
  appTask('задача школы', { name: 'school' }),
];

describe('Свои экраны из кирпичей', () => {
  it('заготовки в наборе нет, граф зелёный', () => {
    const report = ArchReport.of(UiScene.appOf(DEEDS.set, [DEEDS.app]));

    expect(DEEDS.set.modules.map(({ name }) => name)).toEqual(['deeds']);
    expect(report.lines.filter((line) => line.startsWith('UI-'))).toEqual([]);
  });

  it('дела: свои задачи и поручения порознь, чужих нет', async () => {
    const { look, bold } = await deeds([
      errand('позже', { since: dec(25) }),
      ...FOREIGN,
      offered('раньше', { since: dec(21), due: '2026-12-30' }),
      appTask('укроп'),
    ]);

    expect(look().text).toBe(
      [
        'Дела',
        'укроп',
        'раньше\nОт кого: Вера\nГде: Бюро\nСрок: 30 дек.\nЖдёт: с 21 дек.',
        'позже\nОт кого: Вера\nГде: Бюро\nЖдёт: с 25 дек.',
      ].join('\n\n'),
    );
    expect(bold()).toContain('Срок:');
  });

  it('по ссылке — одна она', async () => {
    const { look } = await deeds([errand('а'), errand('б')], {
      taskId: id('б'),
    });

    expect(look().text).toContain('б\n');
    expect(look().text).not.toContain('а\nОт кого');
  });

  it.each(['из школы', 'ничья', 'задача школы', 'нет такой'])(
    'ссылка на «%s» — больше не ждёт',
    async (name) => {
      const { look } = await deeds(FOREIGN, { taskId: id(name) });

      expect(look().text).toBe('Дела\n\nЭта задача больше не ждёт.');
    },
  );

  it('polis не отвечает — сказано словами кирпича', async () => {
    const own = garden();
    own.kit.ucs.answer(ExternalListPersonTasksUcDef, down());
    const { look } = await own.open(DeedsScreenDef.at({}));

    expect(look().text).toContain('Ответ не пришёл. Попробуй ещё раз.');
  });

  it('незнакомый отказ чтения — словами кирпича', async () => {
    const own = garden();
    own.kit.ucs.answer(ExternalListPersonTasksUcDef, unknown());
    const { look } = await own.open(DeedsScreenDef.at({}));

    expect(look().text).toBe('Список сейчас не открывается. Попробуй позже.');
  });

  it('поручение: кнопки по праву, об отказе предупреждено', async () => {
    const mine = await opened(errand('а'));
    const offer = await opened(offered('а'));
    const author = await opened(errand('а'), VERA);

    expect(mine.look().labels).toEqual(['Готово', 'Не могу']);
    expect(mine.look().text).toContain('Откажешься — задача закроется.');
    expect(offer.look().labels).toEqual(['Беру', 'Не могу']);
    expect(offer.look().text).not.toContain('Откажешься');
    expect(author.look().labels).toEqual(['Уже не нужно']);
  });

  it('решение: опередили — сказано, выполнено — экран свежий', async () => {
    const chat = new GardenChat(IVAN, DEEDS);
    const task = errand('а');
    chat.ucs
      .answer(ExternalGetTaskUcDef, ok(task))
      .answer(
        ExternalCompleteTaskUcDef,
        refusal(TaskErrors.CLOSED.make({ state: 'done' })),
      );
    await chat.open(ErrandScreenDef.at({ taskId: task.taskId }));
    await chat.press('Готово');
    expect(chat.text()).toContain('Задачу уже закрыли.');

    chat.ucs.answer(ExternalCompleteTaskUcDef, () => {
      const closed = { at: dec(27) };
      chat.ucs.answer(
        ExternalGetTaskUcDef,
        ok({ ...task, state: 'done', closed }),
      );
      return ok({});
    });
    await chat.open(ErrandScreenDef.at({ taskId: task.taskId }));
    await chat.press('Готово');
    expect(chat.text()).toContain('а\nВыполнена');
    expect(chat.labels()).toEqual([]);
  });

  it('выполненное поручение: что сделано — среди сведений', async () => {
    const { look } = await opened(
      errand('а', {
        state: 'done',
        closed: { at: dec(27), by: IVAN, words: said('Полито') },
      }),
      VERA,
    );

    expect(look().text).toEndWith('Закрыта: 27 дек., Иван\nСделано: Полито');
  });

  it.each(FOREIGN.slice(0, 2))('чужое поручение — такой нет', async (task) => {
    const { look } = await opened(task);

    expect(look().text).toContain('Такой задачи нет.');
    expect(look().text).not.toContain(task.text);
  });

  it('постановка: где, кому, что — и поручение на экране', async () => {
    const chat = new GardenChat(VERA, DEEDS);
    const buro = polis('Бюро');
    const all = [buro, polis('Чужой', { ownerApp: 'school' })];
    chat.ucs
      .answer(ExternalListPersonTasksUcDef, ok([]))
      .answer(ExternalListPolisesUcDef, ok(all.map((one) => listed(one))))
      .answer(ExternalGetPolisUcDef, ({ input }) => {
        const { polisId } = input as { polisId: string };
        return ok(all.find((one) => one.polisId === polisId) ?? buro);
      })
      .answer(
        ExternalGetParticipantsUcDef,
        ok({ participants: [joined(PETR)] }),
      )
      .answer(ExternalCreateTaskUcDef, ok({ taskId: id('полить') }))
      .answer(ExternalGetTaskUcDef, ok(errand('Полить', { polis: buro })));

    await chat.open(DeedsScreenDef.at({}));
    await chat.press('Поручить');
    expect(chat.labels()).toEqual(['Бюро', 'Назад']);
    await chat.press('Бюро');
    expect(chat.labels()).toEqual(['Иван', 'Пётр', 'Ты', 'Назад']);
    await chat.press('Пётр');
    await chat.press('Поручить');
    await chat.say('Полить');

    const sent = chat.ucs.calls.find(({ uc }) => uc === 'createTask');
    expect(sent?.input).toEqual({
      taskId: expect.any(String),
      polisId: buro.polisId,
      assigneeId: PETR.personId,
      text: 'Полить',
    });
    expect(chat.text()).toContain('Полить\nВ работе');
    expect(chat.labels()).toEqual(['Уже не нужно', 'Назад']);
  });

  it.each(['school', undefined])(
    'полис, где хозяин — %s: выбрать некого, места нет',
    async (ownerApp) => {
      const own = garden(VERA);
      const { ownerApp: _, ...rest } = polis('Бюро');
      own.kit.ucs
        .answer(
          ExternalGetPolisUcDef,
          ok(ownerApp === undefined ? rest : { ...rest, ownerApp }),
        )
        .answer(ExternalGetParticipantsUcDef, ok({ participants: [] }));
      const { look } = await own.open(
        GiveScreenDef.at({ polisId: rest.polisId }),
      );

      expect(look().text).toContain('Этого места больше нет.');
    },
  );
});
