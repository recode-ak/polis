import { describe, expect, it } from 'bun:test';
import {
  ExternalGetParticipantsUcDef,
  ExternalGetPolisUcDef,
  ExternalListPolisesUcDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
import {
  ExternalCreateTaskUcDef,
  ExternalGetTaskUcDef,
  TaskErrors,
} from '@polis/domain/projects/contract';
import { CoreErrors, ok } from 'dmg-core';
import { testUuid } from 'dmg-core/testing';
import { NewTaskScreenDef, TaskScreenDef } from '../index';
import {
  APP,
  dec,
  down,
  errand,
  Garden,
  GardenChat,
  IVAN,
  id,
  inside,
  joined,
  json,
  listed,
  member,
  PETR,
  POLIS,
  person,
  polis,
  quit,
  refusal,
  rewrite,
  taken,
  unknown,
  VERA,
} from '../tasks-ui.fixture';
import { NewTaskView } from './new-task.view';

const world = (polises: readonly ReturnType<typeof polis>[], me = VERA) => {
  const garden = new Garden(me);
  garden.kit.ucs
    .answer(
      ExternalListPolisesUcDef,
      ok(
        polises.flatMap((one) => [
          listed(one),
          ...one.inside.map((own) => listed(own, { parentId: one.polisId })),
        ]),
      ),
    )
    .answer(ExternalGetPolisUcDef, ({ input }) => {
      const asked = (input as { polisId: string }).polisId;
      const found = polises.find(({ polisId }) => polisId === asked);
      if (found) return ok(found);
      const parent = polises.find((one) =>
        one.inside.some(({ polisId }) => polisId === asked),
      );
      const own = parent?.inside.find(({ polisId }) => polisId === asked);
      return ok(polis(own?.name ?? '?', { members: own?.members ?? [] }));
    })
    .answer(
      ExternalGetParticipantsUcDef,
      ok({
        participants: [joined(PETR), quit(person('Ушедший'))],
      }),
    );
  return garden;
};

const BURO = testUuid('Бюро');

/** Тот же полис, но хозяин не назван. */
const ownerless = <T extends { ownerApp?: string | undefined }>(one: T) => {
  const { ownerApp: _, ...rest } = one;
  return rest;
};

describe('«Поставить задачу»', () => {
  it('полис один — сразу люди: члены и нынешние участники, себя — «Ты»', async () => {
    const { look } = await world([polis('Бюро')]).open(NewTaskScreenDef.at({}));

    expect(look()).toEqual({
      text: [
        'Поставить задачу',
        'Где: Бюро',
        '',
        'Кому поручить? Отметь одного — он и делает; нескольких — сделает тот, кто возьмёт.',
      ].join('\n'),
      labels: ['Иван', 'Пётр', 'Ты', 'В начало', '🚫 Поставить'],
    });
  });

  it('несколько — сначала где; чужие, ничьи, закрытые и без меня не показаны', async () => {
    const garden = world([
      polis('Бюро', {
        inside: [
          inside('Ремонт'),
          inside('Дочерняя', { kind: 'company' }),
          inside('Закрытый', { closed: { at: dec(3), basis: 'сделали' } }),
          inside('Чужой', { ownerApp: 'school' }),
          ownerless(inside('Ничей')),
          inside('Свой'),
          inside('Без меня', { members: [member(IVAN)] }),
        ],
      }),
      polis('Соседи', { members: [member(PETR)] }),
    ]);
    const { look, act } = await garden.open(NewTaskScreenDef.at({}));

    expect(
      garden.kit.ucs.calls
        .filter(({ uc }) => uc === 'getPolis')
        .map(({ input }) => input),
    ).toEqual([
      { polisId: BURO, nested: true },
      { polisId: testUuid('Соседи'), nested: true },
    ]);
    expect(look()).toEqual({
      text: 'Поставить задачу\n\nГде?',
      labels: ['Бюро', 'Ремонт', 'Дочерняя', 'Свой', 'В начало'],
    });
    expect(await act('pickPolis', { polisId: BURO })).toMatchObject({
      address: json(NewTaskScreenDef.at({ polisId: BURO })),
    });
  });

  it.each([
    ['чужой', polis('Бюро', { ownerApp: 'school' })],
    ['без хозяина', ownerless(polis('Бюро'))],
  ])(
    'адрес на полис %s — «этого места нет», людей не показать',
    async (_, one) => {
      const garden = world([one]);
      const { look } = await garden.open(
        NewTaskScreenDef.at({ polisId: BURO }),
      );

      expect(look()).toEqual({
        text: 'Этого места больше нет.',
        labels: ['Повторить', 'В начало'],
      });
    },
  );

  it('негде — сказано', async () => {
    const { look } = await world([polis('Бюро')], PETR).open(
      NewTaskScreenDef.at({}),
    );

    expect(look()).toEqual({
      text: 'Поставить задачу\n\nПоручать можно там, где ты состоишь. Сейчас такого места нет.',
      labels: ['В начало'],
    });
  });

  it('отметка живёт в адресе; снять — тем же нажатием, и задача уже другая', async () => {
    const garden = world([polis('Бюро')]);
    const { act } = await garden.open(NewTaskScreenDef.at({}));

    const picked = await act('pickPerson', { personId: IVAN.personId });
    expect(picked).toMatchObject({
      address: {
        params: {
          polisId: BURO,
          people: [IVAN.personId],
          taskId: expect.any(String),
        },
      },
    });

    const taskId = id('новая');
    const again = await garden.open(
      NewTaskScreenDef.at({ polisId: BURO, people: [IVAN.personId], taskId }),
    );
    expect(again.look().labels).toContain('✅ Иван');
    expect(again.look().text).toContain('Делает: Иван');
    const cleared = await again.act('pickPerson', { personId: IVAN.personId });
    expect(cleared).toMatchObject({ address: { params: { people: [] } } });
    expect(JSON.stringify(cleared)).not.toContain(taskId);
  });

  const chosen = (...people: readonly { personId: string }[]) =>
    NewTaskScreenDef.at({
      polisId: BURO,
      people: people.map(({ personId }) => personId),
      taskId: id('новая'),
    });

  it('один — исполнитель, несколько — список; дальше экран задачи', async () => {
    const garden = world([polis('Бюро')]);
    garden.kit.ucs.answer(ExternalCreateTaskUcDef, ok({ taskId: id('новая') }));
    const one = await garden.open(chosen(IVAN));
    const moved = await one.act('give', {
      text: 'Позвонить',
      due: '2026-12-30',
    });
    expect(garden.kit.ucs.calls.at(-1)?.input).toEqual({
      taskId: id('новая'),
      polisId: BURO,
      text: 'Позвонить',
      due: '2026-12-30',
      assigneeId: IVAN.personId,
    });
    expect(moved).toMatchObject({
      address: json(TaskScreenDef.at({ taskId: id('новая') })),
    });
    expect(JSON.stringify(moved)).toContain('Задача поставлена.');

    const many = await garden.open(chosen(IVAN, PETR));
    expect(many.look().text).toContain('Возьмёт кто-то один: Иван, Пётр');
    await many.act('give', { text: 'Позвонить' });
    expect(garden.kit.ucs.calls.at(-1)?.input).toEqual({
      taskId: id('новая'),
      polisId: BURO,
      text: 'Позвонить',
      personIds: [IVAN.personId, PETR.personId],
    });
  });

  it('повтор после обрыва — та же задача, а не вторая', async () => {
    const garden = world([polis('Бюро')]);
    const taskId = id('новая');
    garden.kit.ucs.answer(
      ExternalCreateTaskUcDef,
      refusal(TaskErrors.ID_TAKEN.make({ taskId })),
    );
    const { act } = await garden.open(chosen(IVAN));

    const moved = await act('give', { text: 'Позвонить' });

    expect(moved).toMatchObject({
      kind: 'refused',
      refusal: { code: TaskErrors.ID_TAKEN.code, caught: true },
    });
    expect(NewTaskView.caught(TaskErrors.ID_TAKEN.code)).toBe(
      'Эта задача уже поставлена, она есть в «Я поручил». Для новой отметь людей заново.',
    );
  });

  it.each([
    [
      'автора исключили, пока он писал',
      CoreErrors.ACCESS_DENIED.make({
        rule: 'polisMember',
        denyMessage: 'Ставит член полиса: кто в нём, скажет getPolis.',
      }),
      'Ты здесь больше не состоишь, поставить задачу не выйдет.',
    ],
    [
      'отмеченный ушёл',
      TaskErrors.PERSON_NOT_HERE.make({ personId: IVAN.personId }),
      'Кто-то из отмеченных здесь больше не состоит. Нажми «Отмена» и отметь людей заново.',
    ],
    [
      'полис ведёт другое приложение',
      PolisErrors.OWNER_APP_OTHER.make({ ownerApp: 'open-school' }),
      'Здесь задачи ставят в другом приложении.',
    ],
    [
      'полис закрыли',
      PolisErrors.CLOSED.make(),
      'Здесь уже всё закрыто: новую задачу не поставить.',
    ],
    [
      'полиса нет',
      PolisErrors.NOT_FOUND.make({ polisId: BURO }),
      'Этого места больше нет.',
    ],
  ])('%s: сказано просто, написанное цело', async (_, error, words) => {
    const garden = world([polis('Бюро')]);
    garden.kit.ucs.answer(ExternalCreateTaskUcDef, refusal(error));
    const { act } = await garden.open(chosen(IVAN));

    expect(await act('give', { text: 'Позвонить' })).toMatchObject({
      kind: 'refused',
      refusal: { code: error.code, caught: true },
    });
    expect(NewTaskView.caught(error.code)).toBe(words);
  });

  it('отмеченный ушёл — в новую задачу он не попадёт', async () => {
    const garden = world([polis('Бюро')]);
    garden.kit.ucs.answer(ExternalCreateTaskUcDef, ok({ taskId: id('новая') }));
    const { act, look } = await garden.open(chosen(IVAN, person('Ушедший')));

    expect(look().text).toContain('Делает: Иван');
    await act('give', { text: 'Позвонить' });

    expect(garden.kit.ucs.calls.at(-1)?.input).toMatchObject({
      assigneeId: IVAN.personId,
    });
  });

  it('отметка на второй странице на ней и оставляет', async () => {
    const crowd = Array.from({ length: 20 }, (_, i) =>
      person(`Сосед ${String(i).padStart(2, '0')}`),
    );
    const garden = world([
      polis('Бюро', { members: [member(VERA), ...crowd.map(member)] }),
    ]);
    const { act } = await garden.open(
      NewTaskScreenDef.at({ polisId: BURO, page: 1 }),
    );
    const personId = crowd[10]?.personId ?? '';

    expect(await act('pickPerson', { personId })).toMatchObject({
      address: { params: { page: 1, people: [personId] } },
    });
  });

  it('связь оборвалась на постановке — человек остаётся с тем же адресом', async () => {
    const garden = world([polis('Бюро')]);
    garden.kit.ucs.answer(ExternalCreateTaskUcDef, down());
    const { act, shown } = await garden.open(chosen(IVAN));

    expect((await act('give', { text: 'Позвонить' })).kind).toBe('refused');
    expect(shown.view().address).toEqual(json(chosen(IVAN)));
  });

  /** Id задач, которые пробовали поставить. */
  const given = (chat: GardenChat) =>
    chat.ucs.calls
      .filter(({ uc }) => uc === 'createTask')
      .map(({ input }) => (input as { taskId: string }).taskId);

  /** В беседе: «Позвонить» отправлено, а ответ потерян. */
  const lost = async () => {
    const chat = new GardenChat(VERA);
    const task = errand('новая', { text: 'Позвонить' });
    chat.ucs
      .answer(
        ExternalListPolisesUcDef,
        ok([polis('Бюро'), POLIS].map((one) => listed(one, { ownerApp: APP }))),
      )
      .answer(ExternalGetPolisUcDef, ok(polis('Бюро')))
      .answer(ExternalGetParticipantsUcDef, ok({ participants: [] }))
      .answer(ExternalGetTaskUcDef, ok(task));
    chat.loseAnswer(ExternalCreateTaskUcDef, () => {}, { taskId: task.taskId });
    await chat.open(chosen(IVAN));
    await chat.press('Поставить');
    await chat.say('Позвонить');
    await chat.press('След. ▶️');
    await chat.press('✅ Отправить');
    return { chat, task };
  };

  it('в беседе: ответ потерян — написанное цело, «Отправить» ведёт к той же задаче', async () => {
    const { chat, task } = await lost();

    expect(chat.text()).toContain('Ответ не пришёл. Попробуй ещё раз.');
    expect(chat.text()).toContain('Что сделать: Позвонить');

    await chat.press('✅ Отправить');

    expect(chat.text()).toStartWith('Задача поставлена.');
    expect(given(chat)).toEqual([task.taskId, task.taskId]);
  });

  it('в беседе: ответ потерян, текст изменён — открыта задача, какой она записана', async () => {
    const { chat } = await lost();
    await chat.press('◀️ Пред.');
    await rewrite(chat, 'Написать');
    await chat.press('След. ▶️');
    await chat.press('✅ Отправить');

    expect(chat.text()).toStartWith(
      'Прошлая отправка уже принята.\n\nПозвонить\n',
    );
  });

  it('в беседе: первая постановка ещё идёт — те же люди и та же задача', async () => {
    const { chat, task } = await lost();
    chat.ucs.answer(ExternalCreateTaskUcDef, taken('in_progress'));
    await chat.press('✅ Отправить');

    expect(chat.text()).toStartWith('Прошлая отправка ещё идёт.');
    expect(chat.text()).toContain('Делает: Иван');

    chat.ucs.answer(
      ExternalCreateTaskUcDef,
      refusal(TaskErrors.ID_TAKEN.make({ taskId: task.taskId })),
    );
    await chat.press('Поставить');
    await chat.say('Позвонить');
    await chat.press('След. ▶️');
    await chat.press('✅ Отправить');

    expect(chat.text()).toContain('Эта задача уже поставлена');
    expect(new Set(given(chat))).toEqual(new Set([task.taskId]));
    expect(chat.text()).toContain('Что сделать: Позвонить');
  });

  it.each([
    PolisErrors.CLOSED.make(),
    CoreErrors.ACCESS_DENIED.make({
      rule: 'polisMember',
      denyMessage: 'Ставит член полиса: кто в нём, скажет getPolis.',
    }),
  ])('в беседе: отказ $code — написанное цело', async (error) => {
    const { chat } = await lost();
    chat.ucs.answer(ExternalCreateTaskUcDef, refusal(error));
    await chat.press('✅ Отправить');

    expect(chat.text()).toContain('Что сделать: Позвонить');
    expect(chat.labels()).toContain('✅ Отправить');
  });

  it('в беседе: незнакомый отказ — слова платформы, «Отправить» шлёт написанное снова', async () => {
    const { chat, task } = await lost();
    chat.ucs.answer(ExternalCreateTaskUcDef, unknown());
    await chat.press('✅ Отправить');

    expect(chat.text()).toContain(CoreErrors.SERVICE_REFUSED.label);
    expect(chat.text()).not.toContain('не открывается');
    expect(chat.text()).toContain('Что сделать: Позвонить');

    await chat.press('✅ Отправить');

    expect(given(chat)).toEqual([task.taskId, task.taskId, task.taskId]);
  });

  it('длинный список людей — по восемь; отмеченные за страницей названы', async () => {
    const crowd = Array.from({ length: 20 }, (_, i) =>
      person(`Сосед ${String(i).padStart(2, '0')}`),
    );
    const garden = world([
      polis('Бюро', { members: [member(VERA), ...crowd.map(member)] }),
    ]);
    const { look, act } = await garden.open(
      NewTaskScreenDef.at({
        polisId: BURO,
        people: [crowd[15]?.personId ?? ''],
        taskId: id('новая'),
      }),
    );

    expect(look().labels).toHaveLength(8 + 3);
    expect(look().text).toContain('Делает: Сосед 15');
    expect(await act('next')).toMatchObject({
      address: { params: { page: 1, taskId: id('новая') } },
    });
  });

  it('отмеченных больше двадцати — остальные числом', async () => {
    const crowd = Array.from({ length: 21 }, (_, i) => person(`№${i}`));
    const members = [member(VERA), ...crowd.map(member)];
    const garden = world([polis('Бюро', { members })]);
    const all = await garden.open(chosen(...crowd));
    const fits = await garden.open(chosen(...crowd.slice(1)));

    expect(all.look().text).toEndWith(' и ещё 1');
    expect(fits.look().text).not.toContain('и ещё');
  });

  it('имени нет — так и сказано', async () => {
    const { personId } = person('без имени');
    const nobody = { person: { personId }, since: dec(1), voice: false };
    const { look } = await world([
      polis('Бюро', { members: [member(VERA), nobody] }),
    ]).open(NewTaskScreenDef.at({}));

    expect(look().labels).toContain('Имя неизвестно');
  });

  it.each([
    ['listPolises', ExternalListPolisesUcDef, NewTaskScreenDef.at({})],
    ['getPolis у списка', ExternalGetPolisUcDef, NewTaskScreenDef.at({})],
    ['getPolis', ExternalGetPolisUcDef, chosen(IVAN)],
    ['getParticipants', ExternalGetParticipantsUcDef, chosen(IVAN)],
  ])(
    'незнакомый отказ чтения %s — сейчас не открывается',
    async (_, uc, address) => {
      const garden = world([polis('Бюро')]);
      garden.kit.ucs.answer(uc, unknown());

      expect((await garden.open(address)).look()).toEqual({
        text: 'Сейчас не открывается. Попробуй позже.',
        labels: ['Повторить', 'В начало'],
      });
    },
  );

  it('polis молчит', async () => {
    const garden = new Garden(VERA);
    garden.kit.ucs.answer(ExternalListPolisesUcDef, down());

    expect((await garden.open(NewTaskScreenDef.at({}))).look().text).toContain(
      'Ответ не пришёл. Попробуй ещё раз.',
    );
  });
});
