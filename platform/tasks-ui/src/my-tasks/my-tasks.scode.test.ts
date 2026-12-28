import { describe, expect, it } from 'bun:test';
import { ExternalListPolisesUcDef } from '@polis/domain/polis/contract';
import {
  ExternalAcceptStageUcDef,
  ExternalListPersonTasksUcDef,
} from '@polis/domain/projects/contract';
import { ok } from 'dmg-core';
import { MyTasksScreenDef, NewTaskScreenDef, TaskScreenDef } from '../index';
import {
  appTask,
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
  PETR,
  SCHOOL,
  type Task,
  unknown,
} from '../tasks-ui.fixture';

inDecember();

const at = (params: Parameters<typeof MyTasksScreenDef.at>[0]) =>
  MyTasksScreenDef.at(params);

const open = async (
  tasks: readonly Task[],
  params: Parameters<typeof at>[0] = {},
) => {
  const garden = new Garden();
  garden.kit.ucs.answer(ExternalListPersonTasksUcDef, ok([...tasks]));
  return { garden, ...(await garden.open(at(params))) };
};

describe('«На мне»', () => {
  it('поручение: слова, от кого, где, срок, с какого дня ждёт', async () => {
    const { look } = await open([
      errand('Позвонить нотариусу', {
        due: '2026-12-30',
        goal: { projectId: id('goal'), name: 'Ремонт' },
      }),
    ]);

    expect(look()).toEqual({
      text: [
        'На мне · 1 из 1',
        '',
        'Позвонить нотариусу',
        'От кого: Вера',
        'Где: Бюро · цель «Ремонт»',
        'Срок: 30 дек.',
        'Ждёт: с 20 дек.',
      ].join('\n'),
      labels: ['Открыть', 'Поставить задачу', 'Я поручил', 'В начало'],
    });
  });

  it('задача приложения: карточку и кнопки даёт оно, решения — первыми', async () => {
    const { look } = await open(
      [errand('а'), appTask('укроп'), errand('б', { since: dec(26) })],
      {
        page: 1,
      },
    );

    expect(look()).toEqual({
      text: [
        'На мне · 2 из 3',
        '',
        'Полей грядку «укроп»',
        'Сухо второй день',
        'Прогноз: без дождя',
        '',
        'Участок: южный',
        'Воды: ведро',
        'Ждёт: с 24 дек.',
        '',
        'Полил — грядка полита',
        'Грядка — посмотреть её',
      ].join('\n'),
      labels: [
        'Полил',
        'Грядка',
        '« Пред.',
        'След. »',
        'Поставить задачу',
        'Я поручил',
        'В начало',
      ],
    });
  });

  it('подписи карточки вида — жирные, как у поручения', async () => {
    const { bold } = await open([appTask('укроп')]);

    expect(bold()).toEqual([
      'На мне · 1 из 1',
      'Полей грядку «укроп»',
      'Прогноз:',
      'Участок:',
      'Воды:',
      'Ждёт:',
    ]);
  });

  it('предложено списку, никто не взял — сказано, что можно взять', async () => {
    const { look, shown } = await open([offered('Встретить курьера')]);

    expect(look().text).toBe(
      [
        'На мне · 1 из 1',
        '',
        'Встретить курьера',
        'От кого: Вера',
        'Где: Бюро',
        'Ждёт: с 20 дек.',
        '',
        'Её ещё никто не взял — можешь взять ты.',
      ].join('\n'),
    );
    expect(shown.view().data).toMatchObject({ card: { offered: true } });
  });

  const both = [
    { person: IVAN, left: false },
    { person: PETR, left: false },
  ];

  it.each([
    ['поручено ему самому', errand('а')],
    [
      'взял он сам',
      offered('а', {
        state: 'active',
        assignee: { person: IVAN, how: 'taken', at: dec(25), left: false },
      }),
    ],
    ['карточка приложения, зовёт двоих', { ...appTask('укроп'), people: both }],
    [
      'задача приложения без карточки, зовёт двоих',
      { ...appTask('анкета', { kind: 'garden.form' }), people: both },
    ],
  ])('%s — взять нельзя: ни слов, ни поля', async (_, task) => {
    const { look, shown } = await open([task]);

    expect(look().text).toContain('1 из 1');
    expect(look().text).not.toContain('взять');
    const { card } = shown.view().data as { card: object };
    expect('offered' in card).toBe(false);
  });

  it('задачи других приложений не видны и не в счёте', async () => {
    const { look } = await open([
      appTask('чужая', { name: 'school' }),
      errand('своя'),
    ]);

    expect(look().text).toContain('1 из 1\n\nсвоя');
  });

  it('поручения чужого и ничьего полиса не видны и не в счёте', async () => {
    const { look } = await open([
      errand('из школы', { polis: SCHOOL, since: dec(1) }),
      errand('ничья', { polis: NOBODYS, since: dec(2) }),
      errand('своя'),
    ]);

    expect(look().text).toContain('1 из 1\n\nсвоя');
  });

  it('свою задачу приложение показывает и в чужом полисе', async () => {
    const { look } = await open([{ ...appTask('укроп'), polis: SCHOOL }]);

    expect(look().text).toContain('1 из 1\n\nПолей грядку «укроп»');
  });

  it('чужие поручения не занимают места среди первых двадцати', async () => {
    const foreign = Array.from({ length: 25 }, (_, i) =>
      errand(`№${i}`, { polis: SCHOOL, since: dec(1) + i }),
    );
    const { look } = await open([...foreign, errand('своя')]);

    expect(look().text).toContain('1 из 1\n\nсвоя');
    expect(look().text).not.toContain('Это первые');
  });

  it('карточки вида нет — название и день, без кнопок вида', async () => {
    const { look } = await open([appTask('анкета', { kind: 'garden.form' })]);

    expect(look()).toEqual({
      text: 'На мне · 1 из 1\n\nанкета\nЖдёт: с 24 дек.',
      labels: ['Поставить задачу', 'Я поручил', 'В начало'],
    });
  });

  it('карточке нечего решать — задачи нет ни на экране, ни в счёте', async () => {
    const { look } = await open([appTask('сделано'), errand('живая')]);
    const only = await open([appTask('сделано')]);

    expect(look().text).toContain('1 из 1\n\nживая');
    expect(only.look().text).toContain('Ничего не ждёт.');
  });

  it('дольше ждущие первыми: у задачи приложения — его день', async () => {
    const { shown } = await open([
      errand('позже', { since: dec(22) }),
      appTask('раньше', { since: dec(1) }),
    ]);

    expect(JSON.stringify(shown.view().data)).toContain('раньше');
  });

  it('открывается по id задачи и по виду с ключом', async () => {
    const tasks = [errand('а'), appTask('укроп'), appTask('редис')];
    const byId = await open(tasks, { task: id('укроп') });
    const byKey = await open(tasks, { kind: 'garden.water', key: 'редис' });

    expect(byId.look().text).toContain('«укроп»');
    expect(byKey.look().text).toContain('«редис»');
  });

  it.each([
    ['по id', { task: id('нет такой') }],
    ['по виду и ключу', { kind: 'garden.water', key: 'нет такого' }],
    ['карточке нечего решать', { task: id('сделано') }],
    ['поручение чужого полиса', { task: id('из школы') }],
  ])('задачи по ссылке уже нет, %s: другую не показать', async (_, params) => {
    const tasks = [
      errand('а'),
      appTask('укроп'),
      appTask('сделано'),
      errand('из школы', { polis: SCHOOL }),
    ];
    const { look, act } = await open(tasks, params);

    expect(look()).toEqual({
      text: 'На мне\n\nЭта задача тебя больше не ждёт.',
      labels: ['На мне', 'В начало'],
    });
    expect(await act('all')).toMatchObject({ address: json(at({})) });
  });

  it('без ссылки кнопки к «На мне» нет', async () => {
    const { look } = await open([errand('а')]);

    expect(look().labels).not.toContain('На мне');
  });

  it('карточка упала — прочие целы, эта без кнопок, причина в логе', async () => {
    const { look, garden } = await open([
      appTask('сломано'),
      errand('б', { since: dec(26) }),
    ]);

    expect(look()).toEqual({
      text: 'На мне · 1 из 2\n\nсломано\nЖдёт: с 24 дек.',
      labels: ['След. »', 'Поставить задачу', 'Я поручил', 'В начало'],
    });
    expect(garden.log.records).toMatchObject([
      { level: 'error', source: 'polisTasks', meta: { kind: 'garden.water' } },
    ]);
    expect(JSON.stringify(garden.log.records)).toContain('грядка не ответила');
  });

  it('порядок — по дню, который назвало приложение, а не по дню открытия', async () => {
    const { look } = await open([
      appTask('укроп', { since: dec(24) }),
      errand('раньше', { since: dec(22) }),
    ]);

    expect(look().text).toContain('1 из 2\n\nраньше');
  });

  it('срок другого года — с годом, прошедший — как есть', async () => {
    const next = await open([errand('а', { due: '2027-01-15' })]);
    const past = await open([errand('а', { due: '2026-12-01' })]);

    expect(next.look().text).toContain('Срок: 15 янв. 2027 г.');
    expect(past.look().text).toContain('Срок: 1 дек.\n');
  });

  it('ключ бывает и у другого вида: открыта задача названного', async () => {
    const tasks = [
      appTask('другая', { kind: 'garden.form', key: 'общий', since: dec(1) }),
      appTask('редис', { key: 'общий' }),
    ];
    const { look } = await open(tasks, { kind: 'garden.water', key: 'общий' });

    expect(look().text).toContain('2 из 2');
  });

  it('названная задача важнее страницы', async () => {
    const tasks = [errand('а'), errand('б'), errand('в')];
    const { look } = await open(tasks, { task: id('а'), page: 2 });

    expect(look().text).toContain('1 из 3');
  });

  it('страница за концом — последняя', async () => {
    const { look } = await open([errand('а'), errand('б')], { page: 9 });

    expect(look().text).toContain('2 из 2');
  });

  it('длинный список: 20 карточек за раз, остальное названо', async () => {
    const tasks = Array.from({ length: 30 }, (_, i) =>
      errand(`№${i}`, { since: dec(1) + i }),
    );
    const { look } = await open(tasks);
    const far = await open(tasks, { task: id('№27') });

    expect(look().text).toContain('1 из 20');
    expect(look().text).toContain(
      'Это первые 20: остальные появятся, когда разберёшь эти.',
    );
    expect(far.look().text).toContain('21 из 21\n\n№27');
  });

  it('открыта последняя из длинного списка — пропущенные всё равно названы', async () => {
    const tasks = Array.from({ length: 22 }, (_, i) =>
      errand(`№${i}`, { since: dec(1) + i }),
    );
    const last = await open(tasks, { task: id('№21') });
    const only = await open(tasks.slice(0, 21), { task: id('№20') });

    expect(last.look().text).toContain('Это первые');
    expect(only.look().text).not.toContain('Это первые');
  });

  it('первые 20 уже решены — видны следующие, а не «ничего не ждёт»', async () => {
    const solved = Array.from({ length: 20 }, (_, i) =>
      appTask(`сделано ${i}`, { since: dec(1) + i }),
    );
    const { look } = await open([...solved, errand('живая')]);

    expect(look().text).toContain('1 из 1\n\nживая');
    expect(look().text).not.toContain('Это первые');
  });

  it('карточка знает, когда задача потеряет смысл', async () => {
    const { shown } = await open([appTask('укроп', { expiresAt: dec(31) })]);

    expect(shown.view().data).toMatchObject({
      card: { case: { given: { expiresAt: dec(31) } } },
    });
  });

  it('ровно 20 — о продолжении ни слова', async () => {
    const tasks = Array.from({ length: 20 }, (_, i) => errand(`№${i}`));

    expect((await open(tasks)).look().text).not.toContain('Это первые');
  });

  it('пусто — поставить задачу можно и отсюда', async () => {
    const { look, act } = await open([]);

    expect(look()).toEqual({
      text: 'На мне\n\nНичего не ждёт. Когда появится задача, она будет здесь.',
      labels: ['Поставить задачу', 'Я поручил', 'В начало'],
    });
    expect(await act('give')).toMatchObject({
      address: json(NewTaskScreenDef.at({})),
    });
  });

  it('polis не ответил — сказано словами, есть «Повторить»', async () => {
    const garden = new Garden();
    garden.kit.ucs.answer(ExternalListPersonTasksUcDef, down());
    const { look } = await garden.open(at({}));

    expect(look().text).toContain('Ответ не пришёл. Попробуй ещё раз.');
    expect(look().labels).toEqual(['Повторить', 'В начало']);
  });

  it('полисы не прочитались — отказ, а не неполный список', async () => {
    const garden = new Garden();
    garden.kit.ucs
      .answer(ExternalListPersonTasksUcDef, ok([errand('а')]))
      .answer(ExternalListPolisesUcDef, down());
    const { look } = await garden.open(at({}));

    expect(look().text).toContain('Ответ не пришёл. Попробуй ещё раз.');
    expect(look().labels).toEqual(['Повторить', 'В начало']);
  });

  it.each([
    ['listPersonTasks', ExternalListPersonTasksUcDef],
    ['listPolises', ExternalListPolisesUcDef],
  ])('незнакомый отказ чтения %s — список не открывается', async (_, uc) => {
    const garden = new Garden();
    garden.kit.ucs
      .answer(ExternalListPersonTasksUcDef, ok([errand('а')]))
      .answer(uc, unknown());
    const { look } = await garden.open(at({}));

    expect(look()).toEqual({
      text: 'Список сейчас не открывается. Попробуй позже.',
      labels: ['Повторить', 'В начало'],
    });
  });

  it('polis замолчал на открытой карточке — решение приложения исполнено', async () => {
    const { garden, act, look } = await open([appTask('укроп')]);
    garden.kit.ucs
      .answer(ExternalListPersonTasksUcDef, down())
      .answer(ExternalAcceptStageUcDef, ok({ becameCurrent: undefined }));

    const outcome = await act('waterTask.accept');

    expect(outcome.kind).toBe('stayed');
    expect(garden.kit.ucs.names()).toContain('acceptStage');
    expect(look().text).toContain('Ответ не пришёл. Попробуй ещё раз.');
  });

  it('кнопки ведут на соседние задачи и на поручение', async () => {
    const { act } = await open([errand('а'), offered('б'), errand('в')], {
      page: 1,
    });

    expect(await act('next')).toMatchObject({
      address: json(at({ page: 2 })),
    });
    expect(await act('previous')).toMatchObject({
      address: json(at({ page: 0 })),
    });
    expect(await act('open')).toMatchObject({
      address: json(TaskScreenDef.at({ taskId: id('б') })),
    });
  });
});
