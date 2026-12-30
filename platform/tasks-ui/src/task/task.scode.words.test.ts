import { describe, expect, it } from 'bun:test';
import { ExternalListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  ExternalCancelTaskUcDef,
  ExternalCompleteTaskUcDef,
  ExternalDeclineTaskUcDef,
  ExternalEraseTaskWordsUcDef,
  ExternalGetTaskUcDef,
  ExternalSayTaskWordsUcDef,
  ExternalTakeTaskUcDef,
  TaskErrors,
} from '@polis/domain/projects/contract';
import { CoreErrors, ok } from 'dmg-core';
import { TaskScreenDef } from '../index';
import {
  appTask,
  dec,
  down,
  errand,
  GardenChat,
  IVAN,
  inDecember,
  offered,
  PETR,
  refusal,
  rewrite,
  said,
  type Task,
  taken,
  unknown,
  VERA,
} from '../tasks-ui.fixture';

// Слова о сделанном: закрывая, потом, заново после стирания.

inDecember();

const ASK = 'Введи: Что сделано';
const YOURS =
  'Напиши итог и, если нужно, как проверить. Отчёт увидит любой, не только команда';
const SURE = 'Задача выполнена?';
const DOWN = 'Ответ не пришёл. Попробуй ещё раз.';
const LOST = 'Прошло ли действие, неизвестно. Проверь, прежде чем повторить.';
const RECORDED = 'Прошлая отправка уже принята.';
const LONG = 'Символов должно быть не больше 1000';

type Closed = NonNullable<Task['closed']>;

/** Закрыта выполненной; кто закрыл — Иван, пока не назван другой. */
const done = (closed: Partial<Closed> = {}, over: Partial<Task> = {}) =>
  errand('а', {
    state: 'done',
    closed: { at: dec(27), by: IVAN, ...closed },
    ...over,
  });

const start = async (task: Task, me = IVAN) => {
  const chat = new GardenChat(me);
  const now = (fresh: Task) => chat.ucs.answer(ExternalGetTaskUcDef, ok(fresh));
  const sent = (name: string) =>
    chat.ucs.calls.filter(({ uc }) => uc === name).map(({ input }) => input);
  now(task);
  await chat.open(TaskScreenDef.at({ taskId: task.taskId }));
  const buttons = () => chat.labels().filter((one) => one !== 'В начало');
  return { chat, now, sent, buttons };
};

const { taskId } = errand('а');

describe('закрыть и сказать, что сделано', () => {
  const closing = async () => {
    const all = await start(errand('а'));
    all.chat.ucs.answer(ExternalCompleteTaskUcDef, ({ input }) => {
      const { words } = input as { words?: string };
      all.now(done(words === undefined ? {} : { words: said(words, 27) }));
      return ok({});
    });
    await all.chat.press('Выполнено');
    return all;
  };

  it('поле с подсказкой и пропуском, задача ещё открыта', async () => {
    const { chat, sent } = await closing();

    expect(chat.text()).toContain(ASK);
    expect(chat.text()).toContain(YOURS);
    expect(chat.text()).toContain('Пределы: не длиннее 1000 символов');
    expect(chat.labels()).toContain('Без отчёта');
    expect(sent('completeTask')).toEqual([]);
  });

  it('текст, вопрос, «Да» — закрыта со словами', async () => {
    const { chat, sent, buttons } = await closing();
    await chat.say('Договорились на вторник');

    expect(chat.text()).toContain(SURE);
    expect(chat.text()).toContain('Она закроется, открыть её снова нельзя.');
    expect(sent('completeTask')).toEqual([]);

    await chat.press('Да');

    expect(sent('completeTask')).toEqual([
      { taskId, words: 'Договорились на вторник' },
    ]);
    expect(chat.text()).toContain('а\nВыполнена');
    expect(chat.text()).toContain('Сделано: Договорились на вторник');
    expect(buttons()).toEqual(['Исправить отчёт', 'Стереть отчёт']);
  });

  it('«Без отчёта», вопрос, «Да» — закрыта без слов', async () => {
    const { chat, sent, buttons } = await closing();
    await chat.press('Без отчёта');

    expect(chat.text()).toContain(SURE);
    expect(sent('completeTask')).toEqual([]);

    await chat.press('Да');

    // `toEqual` не заметил бы `words: undefined`.
    expect(sent('completeTask')).toStrictEqual([{ taskId }]);
    expect(chat.text()).not.toContain('Сделано');
    expect(buttons()).toEqual(['Добавить отчёт']);
  });

  it('«Нет» — назад к полю, текст цел, задача открыта', async () => {
    const { chat, sent } = await closing();
    await chat.say('Договорились на вторник');
    await chat.press('Нет');

    expect(chat.text()).toContain(ASK);
    expect(sent('completeTask')).toEqual([]);

    // Свой текст человек не видит, но дальше идёт он же.
    await chat.press('След. ▶️');
    expect(chat.text()).toContain(SURE);
    await chat.press('Да');

    expect(sent('completeTask')).toEqual([
      { taskId, words: 'Договорились на вторник' },
    ]);
  });

  it('1001 знак — назван предел; ровно 1000 — и видны целиком', async () => {
    const { chat, sent } = await closing();
    await chat.say('ю'.repeat(1001));

    expect(chat.text()).toContain(ASK);
    expect(chat.text()).toContain(LONG);
    expect(chat.text()).not.toContain(SURE);

    const words = 'ю'.repeat(1000);
    await chat.say(words);
    await chat.press('Да');

    expect(sent('completeTask')).toEqual([{ taskId, words }]);
    expect(chat.text()).toContain(`Сделано: ${words}`);
  });
});

describe.each([
  ['Выполнено', errand('а'), ExternalCompleteTaskUcDef],
  ['Добавить отчёт', done(), ExternalSayTaskWordsUcDef],
  [
    'Исправить отчёт',
    done({ words: said('Звонил') }),
    ExternalSayTaskWordsUcDef,
  ],
] as const)('«%s», связь оборвалась: отчёт цел', (label, task, uc) => {
  const REPORT = 'Договорились на вторник';
  const sure = async (chat: GardenChat) => {
    if (label === 'Выполнено') await chat.press('Да');
  };
  const write = async () => {
    const all = await start(task);
    const { chat } = all;
    return {
      ...all,
      tell: async () => {
        await chat.press(label);
        await chat.say(REPORT);
        await sure(chat);
      },
      again: async () => {
        await chat.press('✅ Отправить');
        await sure(chat);
      },
    };
  };
  const told = done({ words: said(REPORT, 27) });

  it('polis лежит целиком — отчёт перед глазами, фраза одна', async () => {
    const { chat, tell, again } = await write();
    chat.ucs
      .answer(uc, down())
      .answer(ExternalGetTaskUcDef, down())
      .answer(ExternalListPolisesUcDef, down());
    await tell();
    const form = chat.text();

    expect(form.split(DOWN)).toHaveLength(2);
    expect(form).toContain(REPORT);
    expect(form).not.toContain(ASK);
    expect(form).not.toContain(LOST);
    expect(chat.labels()).toContain('✅ Отправить');

    // Всё ещё лежит: ничего не изменилось.
    await again();
    expect(chat.text()).toBe(form);
  });

  it('прошло, а ответ потерян — «Отправить» приводит к отчёту', async () => {
    const { chat, now, buttons, tell, again } = await write();
    chat.loseAnswer(uc, () => now(told));
    await tell();
    expect(chat.text()).toContain(REPORT);
    await again();

    expect(chat.text()).toStartWith('а\nВыполнена\n');
    expect(chat.text()).toEndWith(`Сделано: ${REPORT}`);
    expect(buttons()).toEqual(['Исправить отчёт', 'Стереть отчёт']);
  });

  it('прошло, ответ потерян, текст изменён — виден записанный, его можно исправить', async () => {
    const { chat, now, buttons, tell } = await write();
    chat.loseAnswer(uc, () => now(told));
    await tell();
    await rewrite(chat, 'Перенесли на среду');
    await sure(chat);

    expect(chat.text()).toStartWith(`${RECORDED}\n\nа\nВыполнена\n`);
    expect(chat.text()).toEndWith(`Сделано: ${REPORT}`);
    expect(buttons()).toEqual(['Исправить отчёт', 'Стереть отчёт']);
  });

  // Первая попытка несёт тот же текст: с другим polis ответил бы «input».
  it('первая попытка ещё идёт — так и сказано, карточка свежая', async () => {
    const { chat, tell, again } = await write();
    chat.ucs.answer(uc, down());
    await tell();
    chat.ucs.answer(uc, taken('in_progress'));
    await again();

    expect(chat.text()).toStartWith('Прошлая отправка ещё идёт.');
    expect(chat.text()).toContain('\n\nа\n');
    expect(chat.text()).not.toContain(RECORDED);
  });

  it('прошло, ответ потерян, ввод закрыт — карточка свежая', async () => {
    const { chat, now, buttons, tell } = await write();
    chat.loseAnswer(uc, () => now(told));
    await tell();
    await chat.press('❌ Отмена');
    await chat.press('Закрыть ввод');

    expect(chat.text()).toStartWith(
      'Ввод закрыт. Записалось ли, неизвестно.\n\nа\nВыполнена\n',
    );
    expect(chat.text()).toEndWith(`Сделано: ${REPORT}`);
    expect(buttons()).toEqual(['Исправить отчёт', 'Стереть отчёт']);
  });
});

it('ответ потерян, повтора закрытия polis не узнал — «уже закрыли» и отчёт', async () => {
  const { chat, now } = await start(errand('а'));
  chat.ucs.answer(ExternalCompleteTaskUcDef, down());
  await chat.press('Выполнено');
  await chat.say('Договорились');
  await chat.press('Да');
  now(done({ words: said('Договорились', 27) }));
  chat.ucs.answer(
    ExternalCompleteTaskUcDef,
    refusal(TaskErrors.CLOSED.make({ state: 'done' })),
  );
  await chat.press('✅ Отправить');
  await chat.press('Да');

  expect(chat.text()).toMatch(/^Задачу уже закрыли\.\n+а\nВыполнена\n/);
  expect(chat.text()).toEndWith('Сделано: Договорились');
});

it('ответ потерян, повтора отчёта polis не узнал — «уже такой» и он сам', async () => {
  const { chat, now, buttons } = await start(done());
  chat.ucs.answer(ExternalSayTaskWordsUcDef, down());
  await chat.press('Добавить отчёт');
  await chat.say('Звонил');
  now(done({ words: said('Звонил', 27) }));
  chat.ucs.answer(
    ExternalSayTaskWordsUcDef,
    refusal(TaskErrors.NOTHING_CHANGED.make()),
  );
  await chat.press('✅ Отправить');

  expect(chat.text()).toStartWith('Отчёт уже такой.\n\nа\nВыполнена\n');
  expect(chat.text()).toEndWith('Сделано: Звонил');
  expect(buttons()).toEqual(['Исправить отчёт', 'Стереть отчёт']);
});

describe('polis отказал незнакомо', () => {
  const REFUSED = CoreErrors.SERVICE_REFUSED.label;
  const TEXT = 'Договорились на вторник';

  it.each([
    ['Выполнено', errand('а'), IVAN, ExternalCompleteTaskUcDef],
    ['Отказаться', errand('а'), IVAN, ExternalDeclineTaskUcDef],
    ['Отказаться', offered('а'), IVAN, ExternalDeclineTaskUcDef],
    ['Отменить', errand('а'), VERA, ExternalCancelTaskUcDef],
    ['Добавить отчёт', done(), IVAN, ExternalSayTaskWordsUcDef],
    [
      'Исправить отчёт',
      done({ words: said('Звонил') }),
      IVAN,
      ExternalSayTaskWordsUcDef,
    ],
  ] as const)(
    '«%s» — написанное цело, «Отправить» шлёт его снова',
    async (label, task, me, uc) => {
      const { chat, sent } = await start(task, me);
      const sure = async () => {
        if (label === 'Выполнено') await chat.press('Да');
      };
      chat.ucs.answer(uc, unknown());
      await chat.press(label);
      await chat.say(TEXT);
      await sure();

      expect(chat.text()).toContain(REFUSED);
      expect(chat.text()).not.toContain('не открывается');
      expect(chat.text()).toContain(TEXT);

      await chat.press('✅ Отправить');
      await sure();

      const [first, ...again] = sent(uc.name);
      expect(Object.values(first ?? {})).toContain(TEXT);
      expect(again).toEqual([first]);
    },
  );

  it('«Беру» — сказано, карточка на месте', async () => {
    const { chat, buttons } = await start(offered('а'));
    chat.ucs.answer(ExternalTakeTaskUcDef, unknown());
    await chat.press('Беру');

    expect(chat.text()).toContain(REFUSED);
    expect(chat.text()).not.toContain('не открывается');
    expect(chat.text()).toContain('Ждёт, кто возьмёт');
    expect(buttons()).toContain('Беру');
  });

  it('действие прошло, а карточка не прочлась — слова о чтении', async () => {
    const { chat } = await start(offered('а'));
    chat.ucs
      .answer(ExternalTakeTaskUcDef, ok({}))
      .answer(ExternalGetTaskUcDef, unknown());
    await chat.press('Беру');

    expect(chat.text()).toContain(
      'Задача сейчас не открывается. Попробуй позже.',
    );
    expect(chat.text()).not.toContain(REFUSED);
  });
});

describe('связь оборвалась, писать было нечего: карточка и что случилось', () => {
  it('polis лежит целиком — одно дважды не сказано', async () => {
    const { chat } = await start(offered('а'));
    chat.ucs
      .answer(ExternalTakeTaskUcDef, down())
      .answer(ExternalGetTaskUcDef, down())
      .answer(ExternalListPolisesUcDef, down());
    await chat.press('Беру');

    expect(chat.text()).toStartWith(
      `${LOST}\n\nДанные могли устареть. Нажми кнопку действия — покажу, как сейчас.\n\nа\nЖдёт, кто возьмёт\n`,
    );
    expect(chat.text()).not.toContain(DOWN);
    expect(chat.labels()).toEqual(['Беру', 'Отказаться', 'В начало']);
  });

  it('стирая', async () => {
    const { chat, buttons } = await start(done({ words: said('Звонил') }));
    chat.ucs.answer(ExternalEraseTaskWordsUcDef, down());
    await chat.press('Стереть отчёт');
    await chat.press('Да');

    expect(chat.text()).toContain(LOST);
    expect(chat.text()).not.toContain(DOWN);
    expect(chat.text()).toContain('Сделано: Звонил');
    expect(buttons()).toEqual(['Исправить отчёт', 'Стереть отчёт']);
  });

  it('взявшись: тоже сказано', async () => {
    const { chat } = await start(offered('а'));
    chat.ucs.answer(ExternalTakeTaskUcDef, down());
    await chat.press('Беру');

    expect(chat.text()).toContain(LOST);
    expect(chat.text()).not.toContain(DOWN);
    expect(chat.text()).toContain('Ждёт, кто возьмёт');
  });
});

describe('слова в карточке', () => {
  it.each([
    ['закрывшему', IVAN],
    ['автору', VERA],
    ['прочим', PETR],
  ])('видны %s, после «Закрыта»', async (_, me) => {
    const { chat } = await start(done({ words: said('Звонил') }), me);

    expect(chat.text()).toMatch(/Закрыта: 27 дек\., \S+\nСделано: Звонил$/);
    expect(chat.text()).not.toContain('Отчёт стёрт');
  });

  it('прежние слова не показаны', async () => {
    const words = { ...said('Новое'), previous: [said('Прежнее', 26)] };
    const { chat } = await start(done({ words }));

    expect(chat.text()).toContain('Сделано: Новое');
    expect(chat.text()).not.toContain('Прежнее');
  });

  it('длинные обрезаны: сообщение влезает в Телеграм', async () => {
    const { chat } = await start(done({ words: said('ю'.repeat(4000)) }));

    expect(chat.text()).toContain(`Сделано: ${'ю'.repeat(999)}…`);
    expect(chat.text().length).toBeLessThan(1500);
  });

  it.each([
    ['закрывшему', IVAN],
    ['автору', VERA],
  ])('стёрты — так и сказано %s', async (_, me) => {
    const { chat } = await start(done({ wordsErasedAt: dec(27) }), me);

    expect(chat.text()).toMatch(/\n\nОтчёт стёрт$/);
    expect(chat.text()).not.toContain('Сделано');
  });

  it('закрыта без слов, открыта — ни того, ни другого', async () => {
    for (const task of [done(), errand('а')]) {
      const { chat } = await start(task);

      expect(chat.text()).not.toMatch(/Сделано|Отчёт стёрт/);
    }
  });
});

describe('кнопки отчёта', () => {
  const words = said('Звонил');

  it.each([
    ['слов нет', done(), ['Добавить отчёт']],
    ['слова есть', done({ words }), ['Исправить отчёт', 'Стереть отчёт']],
    ['стёрты', done({ wordsErasedAt: dec(27) }), ['Добавить отчёт']],
  ])('закрывшему, %s', async (_, task, expected) => {
    expect((await start(task)).buttons()).toEqual(expected);
  });

  it('закрыл организатор за исполнителя — его и отчёт', async () => {
    const task = done({ by: PETR, words });

    expect((await start(task, PETR)).buttons()).toEqual([
      'Исправить отчёт',
      'Стереть отчёт',
    ]);
    expect((await start(task, IVAN)).buttons()).toEqual([]);
    expect((await start(task, VERA)).buttons()).toEqual([]);
  });

  it('вышел из полиса — своё слово всё равно за ним', async () => {
    const assignee = { person: IVAN, how: 'taken', at: dec(20), left: true };

    expect((await start(done({ words }, { assignee }))).buttons()).toEqual([
      'Исправить отчёт',
      'Стереть отчёт',
    ]);
  });

  it.each([
    ['отменена', done({}, { state: 'cancelled' })],
    ['отказались', done({}, { state: 'declined' })],
    ['стала целью', done({}, { state: 'became' })],
    [
      'задача приложения',
      { ...appTask('а'), state: 'done', closed: { at: dec(27), by: IVAN } },
    ],
    ['закрыл не человек', errand('а', { state: 'done', closed: { at: 1 } })],
  ])('%s — ничего', async (_, task) => {
    expect((await start(task)).buttons()).toEqual([]);
  });
});

describe('слова потом', () => {
  /** polis, который слова помнит. */
  const alive = async (closed: Partial<Closed>) => {
    const all = await start(done(closed));
    all.chat.ucs
      .answer(ExternalSayTaskWordsUcDef, ({ input }) => {
        const { text } = input as { text: string };
        all.now(done({ words: said(text, 27) }));
        return ok({});
      })
      .answer(ExternalEraseTaskWordsUcDef, () => {
        all.now(done({ wordsErasedAt: dec(27) }));
        return ok({});
      });
    return all;
  };

  it('добавил — сразу, без вопроса', async () => {
    const { chat, sent, buttons } = await alive({});
    await chat.press('Добавить отчёт');
    expect(chat.text()).toContain(ASK);
    expect(chat.text()).toContain(YOURS);
    expect(chat.labels()).not.toContain('Без отчёта');

    await chat.say('Звонил');

    expect(sent('sayTaskWords')).toEqual([{ taskId, text: 'Звонил' }]);
    expect(chat.text()).toContain('Сделано: Звонил');
    expect(buttons()).toEqual(['Исправить отчёт', 'Стереть отчёт']);
  });

  it('исправил — предупреждён о прежнем тексте', async () => {
    const { chat, sent } = await alive({ words: said('Звонил') });
    await chat.press('Исправить отчёт');
    expect(chat.text()).toContain(ASK);
    expect(chat.text()).toContain(
      'Пришли отчёт целиком: он заменит прежний, но и прежний можно будет прочесть. Попало личное — сотри отчёт',
    );
    expect(chat.text()).not.toContain(YOURS);

    await chat.say('Договорился');

    expect(sent('sayTaskWords')).toEqual([{ taskId, text: 'Договорился' }]);
    expect(chat.text()).toContain('Сделано: Договорился');
  });

  it.each([
    ['Добавить отчёт', {}],
    ['Исправить отчёт', { words: said('Звонил') }],
  ])('«%s», 1001 знак — назван предел', async (label, closed) => {
    const { chat, sent } = await alive(closed);
    await chat.press(label);
    await chat.say('ю'.repeat(1001));

    expect(chat.text()).toContain(ASK);
    expect(chat.text()).toContain(LONG);
    expect(sent('sayTaskWords')).toEqual([]);
  });

  it('тот же текст — «Отчёт уже такой.» над карточкой с ним', async () => {
    const { chat, buttons } = await alive({ words: said('Звонил') });
    chat.ucs.answer(
      ExternalSayTaskWordsUcDef,
      refusal(TaskErrors.NOTHING_CHANGED.make()),
    );
    await chat.press('Исправить отчёт');
    await chat.say('Звонил');

    expect(chat.text()).toStartWith('Отчёт уже такой.\n\nа\nВыполнена\n');
    expect(chat.text()).toEndWith('Сделано: Звонил');
    expect(buttons()).toEqual(['Исправить отчёт', 'Стереть отчёт']);
  });

  it('стереть — сначала вопрос; «Нет» ничего не стирает', async () => {
    const { chat, sent } = await alive({ words: said('Звонил') });
    await chat.press('Стереть отчёт');

    expect(chat.text()).toContain('Стереть отчёт?');
    expect(chat.text()).toContain(
      'Текст не вернуть, останется пометка «Отчёт стёрт». Кому сообщение уже пришло, у того текст останется. В собранном итоге дня пересказ останется',
    );

    await chat.press('Нет');

    expect(sent('eraseTaskWords')).toEqual([]);
    expect(chat.text()).toContain('Сделано: Звонил');
  });

  it('стёр и сказал заново', async () => {
    const { chat, sent, buttons } = await alive({ words: said('Звонил') });
    await chat.press('Стереть отчёт');
    await chat.press('Да');

    expect(sent('eraseTaskWords')).toEqual([{ taskId }]);
    expect(chat.text()).toContain('Отчёт стёрт');
    expect(chat.text()).not.toContain('Звонил');
    expect(buttons()).toEqual(['Добавить отчёт']);

    await chat.press('Добавить отчёт');
    await chat.say('Договорился');

    expect(chat.text()).toContain('Сделано: Договорился');
    expect(chat.text()).not.toContain('Отчёт стёрт');
  });

  it('отчёта у задачи не бывает — сказано над карточкой', async () => {
    const { chat } = await alive({ words: said('Звонил') });
    chat.ucs.answer(
      ExternalEraseTaskWordsUcDef,
      refusal(TaskErrors.NOT_DONE.make({ state: 'cancelled' })),
    );
    await chat.press('Стереть отчёт');
    await chat.press('Да');

    expect(chat.text()).toContain('У этой задачи отчёта нет.');
    expect(chat.text()).toContain('а\nВыполнена');
  });
});
