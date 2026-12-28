import { describe, expect, it } from 'bun:test';
import {
  ExternalListPolisesUcDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
import {
  ExternalCancelTaskUcDef,
  ExternalCompleteTaskUcDef,
  ExternalDeclineTaskUcDef,
  ExternalGetTaskUcDef,
  ExternalTakeTaskUcDef,
  TaskErrors,
} from '@polis/domain/projects/contract';
import { type AnyErrorDef, CoreErrors, ok } from 'dmg-core';
import { TaskScreenDef } from '../index';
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
  NOBODYS,
  offered,
  PETR,
  person,
  refusal,
  rewrite,
  SCHOOL,
  said,
  type Task,
  unknown,
  VERA,
} from '../tasks-ui.fixture';

inDecember();

const open = async (task: Task, me = IVAN) => {
  const garden = new Garden(me);
  garden.kit.ucs.answer(ExternalGetTaskUcDef, ok(task));
  const screen = await garden.open(TaskScreenDef.at({ taskId: task.taskId }));
  return { garden, ...screen };
};

const buttons = async (task: Task, me = IVAN) =>
  (await open(task, me))
    .look()
    .labels.filter((label: string) => label !== 'В начало');

describe('поручение', () => {
  it('всё о задаче словами', async () => {
    const { look } = await open(
      errand('Позвонить нотариусу', {
        due: '2026-12-30',
        goal: { projectId: id('goal'), name: 'Ремонт' },
      }),
      VERA,
    );

    expect(look()).toEqual({
      text: [
        'Позвонить нотариусу',
        'В работе',
        '',
        'От кого: ты',
        'Делает: Иван',
        'Где: Бюро · цель «Ремонт»',
        'Срок: 30 дек.',
      ].join('\n'),
      labels: ['Отменить', 'В начало'],
    });
  });

  it('список: кому предложена и кто отказался', async () => {
    const { look } = await open(
      offered('Купить краску', {
        people: [
          { person: IVAN, left: false },
          { person: PETR, left: false, declinedAt: dec(21) },
        ],
      }),
    );

    expect(look().text).toContain('Ждёт, кто возьмёт');
    expect(look().text).toContain('Предложено: ты, Пётр (не берётся)');
  });

  it('делать некому, исполнитель ушёл', async () => {
    const { look } = await open(
      errand('а', {
        vacant: true,
        assignee: { person: PETR, how: 'taken', at: dec(20), left: true },
      }),
      VERA,
    );

    expect(look().text).toContain('Делает: Пётр (уже не здесь)');
    expect(look().text).toContain('Делать некому.');
  });

  it('кнопки — по роли', async () => {
    expect(await buttons(errand('а'))).toEqual(['Выполнено', 'Отказаться']);
    expect(await buttons(errand('а'), PETR)).toEqual([]);
    expect(await buttons(errand('а'), VERA)).toEqual(['Отменить']);
    expect(await buttons(offered('б'))).toEqual(['Беру', 'Отказаться']);
    expect(await buttons(offered('б'), VERA)).toEqual(['Отменить']);
  });

  it('вышел из полиса — кнопок нет: ни исполнителю, ни названному', async () => {
    const doing = errand('а', {
      assignee: { person: IVAN, how: 'assigned', at: dec(20), left: true },
    });
    const asked = offered('б', {
      people: [
        { person: IVAN, left: true },
        { person: PETR, left: false },
      ],
    });

    expect(await buttons(doing)).toEqual([]);
    expect(await buttons(asked)).toEqual([]);
  });

  it('срок и день другого года — с годом', async () => {
    const task = errand('а', {
      due: '2027-01-15',
      state: 'done',
      closed: { at: Date.UTC(2025, 11, 30, 12) },
    });
    const { look } = await open(task);

    expect(look().text).toContain('Срок: 15 янв. 2027 г.');
    expect(look().text).toContain('Закрыта: 30 дек. 2025 г.');
  });

  it('закрытая — и исполнителю кнопок нет', async () => {
    const task = errand('а', { state: 'done', closed: { at: dec(28) } });

    expect(await buttons(task)).toEqual([]);
  });

  it('отказался — ни «Беру», ни «Отказаться»; взял другой — тоже', async () => {
    const declined = offered('б', {
      people: [
        { person: IVAN, left: false, declinedAt: dec(21) },
        { person: PETR, left: false },
      ],
    });
    const taken = offered('б', {
      state: 'active',
      assignee: { person: PETR, how: 'taken', at: dec(21), left: false },
    });

    expect(await buttons(declined)).toEqual([]);
    expect(await buttons(taken)).toEqual([]);
  });

  it.each([
    ['done', 'Выполнена'],
    ['declined', 'Отказались'],
    ['cancelled', 'Отменена'],
    ['expired', 'Истекла'],
    ['became', 'Стала целью'],
    ['paused', 'Закрыта'],
  ])('закрыта исходом %s — «%s», кнопок нет', async (state, words) => {
    const { look } = await open(
      errand('а', {
        state,
        closed: { at: dec(28), by: IVAN, reason: said('уехал') },
      }),
      VERA,
    );

    expect(look().text).toContain(`а\n${words}\n`);
    expect(look().text).toContain('Закрыта: 28 дек., Иван');
    expect(look().text).toContain('Причина: уехал');
    expect(look().labels).toEqual(['В начало']);
  });

  it('имени нет — так и сказано, id не показан', async () => {
    const { personId } = person('без имени');
    const { look } = await open(errand('а', { author: { personId } }));

    expect(look().text).toContain('От кого: имя неизвестно');
    expect(look().text).not.toContain(personId);
  });

  it('длинная причина обрезана: сообщение влезает в Телеграм', async () => {
    const reason = 'ю'.repeat(4000);
    const { look } = await open(
      errand('а', {
        state: 'cancelled',
        closed: { at: dec(28), reason: said(reason) },
      }),
    );

    expect(look().text.length).toBeLessThan(1500);
    expect(look().text).toContain('…');
  });

  it('взять — без вопросов', async () => {
    const { garden, act } = await open(offered('б'));
    garden.kit.ucs.answer(ExternalTakeTaskUcDef, ok({}));

    expect(await act('take')).toMatchObject({ kind: 'stayed' });
    expect(
      garden.kit.ucs.calls.find(({ uc }) => uc === 'takeTask'),
    ).toMatchObject({
      input: { taskId: id('б') },
    });
  });

  it('выполнить — сначала предупреждение', async () => {
    const { garden, act } = await open(errand('а'));
    garden.kit.ucs.answer(ExternalCompleteTaskUcDef, ok({}));

    expect(await act('complete', {}, false)).toEqual({
      kind: 'confirm',
      label: 'Задача выполнена?',
      description: 'Она закроется, открыть её снова нельзя.',
    });
    expect(await act('complete')).toMatchObject({ kind: 'stayed' });
  });

  it('отказаться и отменить — с причиной', async () => {
    const mine = await open(errand('а'));
    mine.garden.kit.ucs.answer(ExternalDeclineTaskUcDef, ok({}));
    const given = await open(errand('а'), VERA);
    given.garden.kit.ucs.answer(ExternalCancelTaskUcDef, ok({}));

    expect((await mine.act('decline', {})).kind).toBe('rejected');
    await mine.act('decline', { reason: 'уехал' });
    await given.act('cancel', { reason: 'не нужно' });

    const sent = ({ garden }: typeof mine, name: string) =>
      garden.kit.ucs.calls.find(({ uc }) => uc === name);
    expect(sent(mine, 'declineTask')).toMatchObject({
      input: { taskId: id('а'), reason: 'уехал' },
    });
    expect(sent(given, 'cancelTask')).toMatchObject({
      input: { taskId: id('а'), reason: 'не нужно' },
    });
  });

  it.each([
    [
      'закрыли',
      TaskErrors.CLOSED.make({ state: 'done' }),
      'Задачу уже закрыли.',
    ],
    [
      'взял другой',
      TaskErrors.TAKEN.make({ assigneeId: PETR.personId }),
      'Задачу уже делают.',
    ],
    [
      'уже отказался',
      TaskErrors.ALREADY_DECLINED.make(),
      'От этой задачи уже был отказ.',
    ],
    [
      'другое приложение',
      PolisErrors.OWNER_APP_OTHER.make({ ownerApp: 'school' }),
      'Эту задачу ведут в другом приложении.',
    ],
    [
      'задачу открыло приложение',
      TaskErrors.OF_APP.make({ app: 'garden' }),
      'Эту задачу закроет само приложение.',
    ],
    [
      'человек вышел или задачу передали',
      CoreErrors.ACCESS_DENIED.make({
        rule: 'taskAssignee',
        denyMessage:
          'Берёт названный: кто назван, скажет getTask, возьми — takeTask.',
      }),
      'Тебе её уже не изменить: задачу передали другим или ты там больше не состоишь.',
    ],
  ])('опередили — %s: сказано, экран свежий', async (_, error, words) => {
    const { garden, act } = await open(offered('б'));
    garden.kit.ucs.answer(ExternalTakeTaskUcDef, refusal(error));

    const outcome = await act('take');

    expect(outcome).toMatchObject({ kind: 'stayed' });
    expect(JSON.stringify(outcome)).toContain(words);
    expect(JSON.stringify(outcome)).not.toMatch(/[a-z]+Task\b/);
    const after = garden.kit.ucs.names();
    expect(after.slice(after.indexOf('takeTask'))).toContain('getTask');
  });

  it('polis молчит и на действии — «ответ не пришёл»', async () => {
    const { garden, act, look } = await open(offered('б'));
    garden.kit.ucs
      .answer(ExternalTakeTaskUcDef, down())
      .answer(ExternalGetTaskUcDef, down());

    await act('take');

    expect(look().text).toContain('Ответ не пришёл. Попробуй ещё раз.');
  });

  it.each([
    ['getTask', ExternalGetTaskUcDef],
    ['listPolises', ExternalListPolisesUcDef],
  ])('незнакомый отказ чтения %s — задача не открывается', async (_, uc) => {
    const garden = new Garden();
    garden.kit.ucs
      .answer(ExternalGetTaskUcDef, ok(errand('а')))
      .answer(uc, unknown());
    const { look } = await garden.open(TaskScreenDef.at({ taskId: id('а') }));

    expect(look()).toEqual({
      text: 'Задача сейчас не открывается. Попробуй позже.',
      labels: ['Повторить', 'В начало'],
    });
  });

  it('незнакомый отказ действия — слова платформы, экран свежий', async () => {
    const { garden, act, look } = await open(offered('б'));
    garden.kit.ucs.answer(ExternalTakeTaskUcDef, unknown());

    const outcome = await act('take');

    expect(outcome).toMatchObject({
      kind: 'stayed',
      note: CoreErrors.SERVICE_REFUSED.label,
    });
    expect(look().text).toContain('Ждёт, кто возьмёт');
    expect(look().text).not.toContain('не открывается');
  });

  it('каждый отказ действий назван своими словами', () => {
    const { catches, actions } = TaskScreenDef;
    const own = new Set(catches.map(({ code }) => code));
    const possible = Object.values(actions).flatMap(
      ({ uc }): readonly AnyErrorDef[] => uc?.errors ?? [],
    );

    expect(possible.length).toBeGreaterThan(0);
    expect(
      [...possible, CoreErrors.ACCESS_DENIED]
        .map(({ code }) => code)
        .filter((code) => !own.has(code)),
    ).toEqual([]);
  });

  it('полиса задачи нет — тоже «такой задачи нет»', async () => {
    const garden = new Garden();
    const [taskId, polisId] = [id('а'), id('полис')];
    garden.kit.ucs.answer(
      ExternalGetTaskUcDef,
      refusal(PolisErrors.NOT_FOUND.make({ polisId })),
    );
    const { look } = await garden.open(TaskScreenDef.at({ taskId }));

    expect(look().text).toContain('Такой задачи нет.');
  });

  it('задачи нет', async () => {
    const garden = new Garden();
    const taskId = id('нет');
    garden.kit.ucs.answer(
      ExternalGetTaskUcDef,
      refusal(TaskErrors.NOT_FOUND.make({ taskId })),
    );
    const { look } = await garden.open(TaskScreenDef.at({ taskId }));

    expect(look().text).toContain('Такой задачи нет.');
  });

  it.each([
    ['поручение чужого полиса', errand('а', { polis: SCHOOL })],
    ['поручение полиса без хозяина', errand('а', { polis: NOBODYS })],
    ['задача другого приложения', appTask('а', { name: 'school' })],
  ])('%s — «такой задачи нет», о ней ни слова', async (_, task) => {
    const { look } = await open(task);

    expect(look()).toEqual({
      text: 'Такой задачи нет.',
      labels: ['Повторить', 'В начало'],
    });
  });

  it('полисы не прочитались — «ответ не пришёл», а не «нет»', async () => {
    const garden = new Garden();
    garden.kit.ucs
      .answer(ExternalGetTaskUcDef, ok(errand('а')))
      .answer(ExternalListPolisesUcDef, down());
    const { look } = await garden.open(TaskScreenDef.at({ taskId: id('а') }));

    expect(look().text).toContain('Ответ не пришёл. Попробуй ещё раз.');
  });

  it('задачу приложения люди не закрывают: кнопок нет', async () => {
    const { look } = await open(appTask('укроп'));

    expect(look().labels).toEqual(['В начало']);
    expect(look().text).toContain('укроп\nОткрыта');
  });

  it('предложено больше чем двадцати — остальные числом', async () => {
    const people = Array.from({ length: 21 }, (_, i) => ({
      person: person(`№${i}`),
      left: false,
    }));
    const all = await open(offered('б', { people }));
    const fits = await open(offered('б', { people: people.slice(1) }));

    expect(all.look().text).toContain('№19 и ещё 1');
    expect(fits.look().text).not.toContain('и ещё');
  });

  it('списка нет — о нём ни слова', async () => {
    const { people: _, ...bare } = offered('б');

    expect((await open(bare)).look().text).not.toContain('Предложено');
  });
});

describe('поручение в беседе', () => {
  const start = async (task: Task, me = IVAN) => {
    const chat = new GardenChat(me);
    chat.ucs.answer(ExternalGetTaskUcDef, ok(task));
    await chat.open(TaskScreenDef.at({ taskId: task.taskId }));
    return chat;
  };

  describe.each([
    ['Отказаться', ExternalDeclineTaskUcDef, IVAN, 'declined'],
    ['Отменить', ExternalCancelTaskUcDef, VERA, 'cancelled'],
  ])('«%s», связь оборвалась', (label, uc, me, state) => {
    const REASON = 'уехал до пятницы';
    const refuse = async (chat: GardenChat) => {
      await chat.press(label);
      await chat.say(REASON);
    };
    const closed = errand('а', { state, closed: { at: dec(27), by: me } });

    it('причина цела, «Отправить» посылает её же', async () => {
      const chat = await start(errand('а'), me);
      chat.ucs.answer(uc, down());
      await refuse(chat);

      expect(chat.text()).toContain('Ответ не пришёл. Попробуй ещё раз.');
      expect(chat.text()).toContain(REASON);
      expect(chat.text()).not.toContain('Введи');

      chat.ucs.answer(uc, ok({}));
      await chat.press('✅ Отправить');

      const sent = { taskId: errand('а').taskId, reason: REASON };
      expect(
        chat.ucs.calls
          .filter((call) => call.uc === uc.name)
          .map(({ input }) => input),
      ).toEqual([sent, sent]);
      expect(chat.text()).not.toContain(REASON);
    });

    it('прошло, а ответ потерян — «Отправить» приводит к закрытой', async () => {
      const chat = await start(errand('а'), me);
      chat.loseAnswer(uc, () => {
        chat.ucs.answer(ExternalGetTaskUcDef, ok(closed));
      });
      await refuse(chat);
      await chat.press('✅ Отправить');

      expect(chat.text()).toMatch(/^а\n(Отказались|Отменена)\n/);
    });

    it('ответ потерян, причина изменена — видна записанная', async () => {
      const chat = await start(errand('а'), me);
      chat.loseAnswer(uc, () => {
        const reason = said(REASON, 27);
        const words = { ...closed, closed: { at: dec(27), by: me, reason } };
        chat.ucs.answer(ExternalGetTaskUcDef, ok(words));
      });
      await refuse(chat);
      await rewrite(chat, 'заболел');

      expect(chat.text()).toMatch(
        /^Прошлая отправка уже принята\.\n+а\n(Отказались|Отменена)\n/,
      );
      expect(chat.text()).toContain(`Причина: ${REASON}`);
    });

    it('повтора polis не узнал — сказано, что уже закрыта', async () => {
      const chat = await start(errand('а'), me);
      chat.ucs.answer(uc, down());
      await refuse(chat);
      chat.ucs
        .answer(ExternalGetTaskUcDef, ok(closed))
        .answer(uc, refusal(TaskErrors.CLOSED.make({ state })));
      await chat.press('✅ Отправить');

      expect(chat.text()).toMatch(
        /^Задачу уже закрыли\.\n+а\n(Отказались|Отменена)\n/,
      );
    });
  });

  const asks = async (task: Task) => {
    const chat = await start(task);
    await chat.press('Отказаться');
    return chat.text();
  };
  const CLOSES = 'задача закроется';

  it('отказ закроет задачу — предупреждает, пока причину не написали', async () => {
    const last = offered('в', {
      people: [
        { person: IVAN, left: false },
        { person: PETR, left: false, declinedAt: dec(21) },
      ],
    });

    expect(await asks(errand('а'))).toContain(CLOSES);
    expect(await asks(last)).toContain(CLOSES);
  });

  it('есть кому взять вместо него — не предупреждает', async () => {
    const taken = offered('г', {
      state: 'active',
      assignee: { person: IVAN, how: 'taken', at: dec(21), left: false },
    });

    expect(await asks(offered('б'))).not.toContain(CLOSES);
    expect(await asks(taken)).not.toContain(CLOSES);
  });
});
