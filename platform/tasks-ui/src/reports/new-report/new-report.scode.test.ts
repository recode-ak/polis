import { afterEach, describe, expect, it, setSystemTime } from 'bun:test';
import {
  ExternalGetPolisUcDef,
  ExternalListPersonParticipationsUcDef,
  ExternalListPolisesUcDef,
  PolisErrors,
} from '@polis/domain/polis/contract';
import {
  ExternalListProjectsUcDef,
  ProjectErrors,
} from '@polis/domain/projects/contract';
import {
  ExternalWriteReportUcDef,
  ReportErrors,
} from '@polis/domain/reports/contract';
import { CoreErrors, type DomainError, ok } from 'dmg-core';
import { testUuid } from 'dmg-core/testing';
import { NewReportScreenDef, ReportScreenDef } from '../../index';
import {
  dec,
  down,
  Garden,
  GardenChat,
  IVAN,
  inDecember,
  inside,
  member,
  PETR,
  polis,
  refusal,
  rewrite,
  taken,
  unknown,
  VERA,
} from '../../tasks-ui.fixture';
import {
  DONE,
  type Entry,
  goal,
  json,
  places,
  records,
  report,
  reportId,
  takesPart,
  went,
} from '../reports.fixture';
import { NewReportView } from './new-report.view';

inDecember();
afterEach(() => {
  setSystemTime(dec(27));
});

const BURO = testUuid('Бюро');
const NEW = reportId('новая');
const DAY = '2026-12-27';
const REPAIR = goal('Ремонт');

type Params = Parameters<typeof NewReportScreenDef.at>[0];
type World = Parameters<typeof places>[1];

const at = (over: Partial<Params> = {}) =>
  NewReportScreenDef.at({ reportId: NEW, day: DAY, ...over });

const ready = at({ polisId: BURO, placeId: REPAIR.projectId });

const world = (
  polises: World['polises'],
  rest: Omit<World, 'polises'> = {},
  me = IVAN,
) => {
  const garden = new Garden(me, DONE);
  places(garden.kit.ucs, { polises, ...rest });
  return garden;
};

const withGoal = () => world([polis('Бюро')], { goals: { Бюро: [REPAIR] } });

/** Входы `writeReport`, что ушли в polis. */
const sent = (ucs: Garden['kit']['ucs']) =>
  ucs.calls.filter(({ uc }) => uc === 'writeReport').map(({ input }) => input);

const DAYS = ['✅ Сегодня, 27 дек.', 'Вчера, 26 дек.', 'Другой день'];

describe('где', () => {
  it('место одно — не спрашиваем: сразу день и «Записать»', async () => {
    const { look } = await world([polis('Бюро')]).open(at());

    expect(look()).toEqual({
      text: 'Записать сделанное\nГде: Бюро\nКогда: сегодня, 27 дек.',
      labels: [...DAYS, 'Записать', 'В начало'],
    });
  });

  it('несколько — сначала где: и члену, и нынешнему участнику, без повторов', async () => {
    const guest = [member(VERA)];
    const joinable = polis('Кружок', { members: guest });
    const left = polis('Прежний', { members: guest });
    const garden = world(
      [
        polis('Бюро', {
          inside: [
            inside('Ремонт', { members: [member(IVAN)] }),
            inside('Закрытый', {
              members: [member(IVAN)],
              closed: { at: dec(3), basis: 'сделали' },
            }),
            inside('Чужой', { members: [member(IVAN)], ownerApp: 'school' }),
            inside('Ничей', { members: [member(IVAN)], ownerApp: undefined }),
            inside('Без меня'),
          ],
        }),
        joinable,
        left,
        polis('Чужой кружок', { members: guest, ownerApp: 'school' }),
        polis('Ничей кружок', { members: guest, ownerApp: undefined }),
        polis('Закрытый кружок', {
          members: guest,
          closed: { at: dec(3), basis: 'сделали' },
        }),
      ],
      {
        joined: [
          takesPart(polis('Бюро')),
          takesPart(joinable),
          takesPart(left, true),
          takesPart(polis('Чужой кружок')),
          takesPart(polis('Ничей кружок')),
          takesPart(polis('Закрытый кружок')),
        ],
      },
    );
    const { look, act } = await garden.open(at());

    expect(look()).toEqual({
      text: 'Записать сделанное\n\nГде сделано?',
      labels: ['Бюро', 'Ремонт', 'Кружок', 'В начало'],
    });
    expect(went(await act('pickPlace', { placeId: BURO }))).toEqual(
      json(at({ polisId: BURO })),
    );
  });

  it('есть открытые цели — к чему запись; закрытых и проектов нет', async () => {
    const garden = world([polis('Бюро')], {
      goals: {
        Бюро: [
          REPAIR,
          goal('Закрытая', { closed: { at: dec(3) } }),
          goal('Проект', { ownPolisId: testUuid('свой') }),
          goal('Текущая', { current: true }),
        ],
      },
    });
    const { look, act } = await garden.open(at());

    expect(look()).toEqual({
      text: 'Записать сделанное\nГде: Бюро\n\nК какой цели?',
      labels: ['Без цели', 'Ремонт', 'Текущая', 'В начало'],
    });
    expect(await act('pickPlace', { placeId: REPAIR.projectId })).toMatchObject(
      { address: json(ready) },
    );
    expect(went(await act('pickPlace', { placeId: BURO }))).toEqual(
      json(at({ polisId: BURO, placeId: BURO })),
    );
  });

  it('выбрано — видно, и сменить можно; день прежний', async () => {
    const garden = withGoal();
    const { look, act } = await garden.open(
      at({ polisId: BURO, placeId: REPAIR.projectId, day: '2026-12-20' }),
    );

    expect(look()).toEqual({
      text: 'Записать сделанное\nГде: Бюро · цель «Ремонт»\nКогда: 20 дек.',
      labels: [
        'Сегодня, 27 дек.',
        'Вчера, 26 дек.',
        'Другой день',
        'Другое место',
        'Записать',
        'В начало',
      ],
    });
    expect(went(await act('otherPlace'))).toEqual(
      json(at({ day: '2026-12-20' })),
    );
  });

  it('«Без цели» — запись к самому полису', async () => {
    const { look } = await withGoal().open(
      at({ polisId: BURO, placeId: BURO }),
    );

    expect(look().text).toContain('Где: Бюро\nКогда');
  });

  it('полис выбран, цель ещё нет — полис можно сменить', async () => {
    const { look } = await withGoal().open(at({ polisId: BURO }));

    expect(look().labels).toEqual([
      'Без цели',
      'Ремонт',
      'Другое место',
      'В начало',
    ]);
  });

  it('полис внутри другого — виден: спрошены и вложенные', async () => {
    const garden = world([
      polis('Бюро', {
        members: [member(VERA)],
        inside: [inside('Ремонт', { members: [member(IVAN)] })],
      }),
    ]);
    const { look } = await garden.open(at());

    expect(look().text).toContain('Где: Ремонт');
    expect(
      garden.kit.ucs.calls
        .filter(({ uc }) => uc === 'getPolis')
        .map(({ input }) => input),
    ).toEqual([{ polisId: BURO, nested: true }]);
  });

  it('негде — сказано', async () => {
    const { look } = await world([polis('Бюро')], {}, PETR).open(at());

    expect(look()).toEqual({
      text: 'Записать сделанное\n\nЗаписать можно там, где ты состоишь или участвуешь. Сейчас такого места нет.',
      labels: ['В начало'],
    });
  });

  it('мест больше восьми — страницами; выбор начинает следующий список сначала', async () => {
    const polises = Array.from({ length: 10 }, (_, i) => polis(`Полис ${i}`));
    const garden = world(polises);
    const first = await garden.open(at());

    expect(first.look().labels).toHaveLength(8 + 2);
    expect(first.look().labels).not.toContain('« Пред.');
    expect(went(await first.act('next'))).toEqual(json(at({ page: 1 })));

    const second = await garden.open(at({ page: 1 }));
    expect(second.look().labels).toEqual([
      'Полис 8',
      'Полис 9',
      '« Пред.',
      'В начало',
    ]);
    expect(went(await second.act('previous'))).toEqual(json(at({ page: 0 })));
    const placeId = testUuid('Полис 9');
    expect(went(await second.act('pickPlace', { placeId }))).toEqual(
      json(at({ polisId: placeId })),
    );
  });

  it('полис выбран — остальные полисы заново не читаются', async () => {
    const garden = world([polis('Бюро'), polis('Соседи')]);
    await garden.open(at({ polisId: BURO }));

    expect(
      garden.kit.ucs.calls
        .filter(({ uc }) => uc === 'getPolis')
        .map(({ input }) => (input as { polisId: string }).polisId),
    ).toEqual([BURO]);
  });

  it.each([
    ['закрыли', [polis('Бюро', { closed: { at: dec(26), basis: 'всё' } })]],
    ['человек вышел', [polis('Бюро', { members: [member(VERA)] })]],
    ['отдали другому приложению', [polis('Бюро', { ownerApp: 'school' })]],
    ['остался без хозяина', [polis('Бюро', { ownerApp: undefined })]],
    ['нет вовсе', []],
  ])('полис из адреса %s — «этого места нет»', async (_, polises) => {
    const { look } = await world(polises).open(at({ polisId: BURO }));

    expect(look()).toEqual({
      text: 'Этого места больше нет.',
      labels: ['Повторить', 'В начало'],
    });
  });

  it.each([
    ['закрыли', [{ ...REPAIR, closed: { at: dec(26) } }]],
    ['получила свой полис', [{ ...REPAIR, ownPolisId: testUuid('свой') }]],
    ['ушла в другой полис', []],
  ] as const)('цель из адреса %s — «этого места нет»', async (_, goals) => {
    const garden = world([polis('Бюро')], { goals: { Бюро: goals } });

    expect((await garden.open(ready)).look().text).toBe(
      'Этого места больше нет.',
    );
  });
});

describe('когда', () => {
  it('вчера — нажатием, место прежнее', async () => {
    const { act } = await withGoal().open(ready);

    expect(went(await act('pickDay', { day: '2026-12-26' }))).toEqual(
      json(at({ polisId: BURO, placeId: REPAIR.projectId, day: '2026-12-26' })),
    );
  });

  it('сегодня — в поясе человека: за полночь в Уральске это уже 28-е', async () => {
    setSystemTime(Date.UTC(2026, 11, 27, 19, 30));
    const { look } = await world([polis('Бюро')]).open(
      at({ day: '2026-12-28' }),
    );

    expect(look().text).toContain('Когда: сегодня, 28 дек.');
    expect(look().labels).toContain('✅ Сегодня, 28 дек.');
    expect(look().labels).toContain('Вчера, 27 дек.');
  });

  it('полночь, пока форма открыта, — запись за тот день, что был на экране', async () => {
    const garden = world([polis('Бюро')]);
    garden.kit.ucs.answer(ExternalWriteReportUcDef, ok({ recorded: true }));
    const { act } = await garden.open(at());
    setSystemTime(dec(28));
    await act('write', { text: 'Починил кран' });

    expect(sent(garden.kit.ucs)).toMatchObject([{ day: DAY }]);
    const again = await garden.open(at());
    expect(again.look().text).toContain('Когда: вчера, 27 дек.');
    expect(again.look().labels).toContain('✅ Вчера, 27 дек.');
  });

  it('другой день — в беседе, датой', async () => {
    const chat = new GardenChat(IVAN, DONE);
    places(chat.ucs, { polises: [polis('Бюро')] });
    await chat.open(at());
    await chat.press('Другой день');

    expect(chat.text()).toContain('Введи: За какой день');
    expect(chat.text()).toContain('Сегодня или раньше, например 20.12.2026');

    await chat.say('позавчера');
    expect(chat.text()).toContain('Нужен день');

    await chat.say('20.12.2026');
    expect(chat.text()).toContain('Когда: 20 дек.');
  });

  it.each([
    ['28.12.2026', 'завтра'],
    ['01.02.2027', 'потом'],
  ])('%s, %s — не предлагаем: сказано, день прежний', async (day) => {
    const chat = new GardenChat(IVAN, DONE);
    places(chat.ucs, { polises: [polis('Бюро')] });
    await chat.open(at());
    await chat.press('Другой день');
    await chat.say(day);

    expect(chat.text()).toStartWith('Этот день ещё не наступил, день прежний.');
    expect(chat.text()).toContain('Когда: сегодня, 27 дек.');
  });

  it('сегодня датой — можно', async () => {
    const { act } = await world([polis('Бюро')]).open(
      at({ day: '2026-12-20' }),
    );

    expect(went(await act('otherDay', { day: DAY }))).toEqual(json(at()));
  });

  it('дня нет среди последних 30 — сказано, записать можно', async () => {
    const garden = world([polis('Бюро')]);
    const old = await garden.open(at({ day: '2026-11-27' }));

    expect(old.look().text).toBe(
      [
        'Записать сделанное',
        'Где: Бюро',
        'Когда: 27 нояб.',
        '',
        'В «Сделано мной» этой записи не будет: там последние 30 дней. Коллеги её увидят.',
      ].join('\n'),
    );
    expect(old.look().labels).toContain('Записать');

    const first = await garden.open(at({ day: '2026-11-28' }));
    expect(first.look().text).toEndWith('Когда: 28 нояб.');
  });

  it('в адресе завтра — «Записать» закрыто, день сменить можно', async () => {
    const { shown, look } = await world([polis('Бюро')]).open(
      at({ day: '2026-12-28' }),
    );

    expect(look().labels).toEqual([
      'Сегодня, 27 дек.',
      'Вчера, 26 дек.',
      'Другой день',
      'В начало',
      '🚫 Записать',
    ]);
    expect(JSON.stringify(shown.view())).toContain('Этот день ещё не наступил');
  });
});

/** В беседе; polis помнит, что записали, и отдаёт это экрану записи. */
const start = async (address = at()) => {
  const chat = new GardenChat(IVAN, DONE);
  places(chat.ucs, {
    polises: [polis('Бюро')],
    goals: { Бюро: address === ready ? [REPAIR] : [] },
  });
  const entries: Entry[] = [];
  records(chat.ucs, entries);
  const put = (text: string) =>
    entries.splice(
      0,
      1,
      report('новая', 27, {
        polis: { polisId: BURO, name: 'Бюро' },
        words: { text, at: dec(27) },
      }),
    );
  await chat.open(address);
  await chat.press('Записать');
  return { chat, put };
};

const DOWN = 'Ответ не пришёл. Попробуй ещё раз.';

describe('что', () => {
  it('к полису: поле с подсказкой, текст — и открыта сама запись', async () => {
    const { chat, put } = await start();
    chat.ucs.answer(ExternalWriteReportUcDef, ({ input }) => {
      put((input as { text: string }).text);
      return ok({ recorded: true });
    });

    expect(chat.text()).toContain('Введи: Что сделано');
    expect(chat.text()).toContain(
      'Напиши, что сделано и какой результат. Запись увидят все',
    );
    expect(chat.text()).toContain('Пределы: не длиннее 1000 символов');

    await chat.say('Починил кран');

    // `toEqual` не заметил бы `goalId: undefined`.
    expect(sent(chat.ucs)).toStrictEqual([
      { reportId: NEW, polisId: BURO, day: DAY, text: 'Починил кран' },
    ]);
    expect(chat.text()).toBe(
      [
        'Записано.',
        '',
        'Запись',
        'Когда: сегодня, 27 дек.',
        'Где: Бюро',
        'Сделано: Починил кран',
      ].join('\n'),
    );
  });

  it('записано — в форму не вернуться: второе дело начинают из списка, с новым id', async () => {
    const { chat, put } = await start();
    chat.ucs.answer(ExternalWriteReportUcDef, ({ input }) => {
      put((input as { text: string }).text);
      return ok({ recorded: true });
    });
    await chat.say('Починил кран');

    expect(chat.labels()).toEqual([
      'Исправить текст',
      'Стереть',
      'К записям',
      'В начало',
    ]);

    await chat.back();
    expect(chat.text()).toStartWith('Сделано мной');

    await chat.press('Записать сделанное');
    await chat.press('Записать');
    await chat.say('Покрасил дверь');

    const ids = sent(chat.ucs).map(
      (input) => (input as { reportId: string }).reportId,
    );
    expect(ids).toHaveLength(2);
    expect(ids[1]).not.toBe(NEW);
  });

  it('к цели — с ней, за выбранный день', async () => {
    const garden = withGoal();
    garden.kit.ucs.answer(ExternalWriteReportUcDef, ok({ recorded: true }));
    const day = '2026-12-20';
    const { act } = await garden.open(
      at({ polisId: BURO, placeId: REPAIR.projectId, day }),
    );

    expect(went(await act('write', { text: 'Починил' }))).toEqual(
      json(ReportScreenDef.at({ reportId: NEW, day })),
    );
    expect(sent(garden.kit.ucs)).toEqual([
      {
        reportId: NEW,
        polisId: BURO,
        goalId: REPAIR.projectId,
        day,
        text: 'Починил',
      },
    ]);
  });

  it('пустой и 1001 знак — не ушли; ровно 1000 — ушли', async () => {
    const { chat } = await start();
    chat.ucs.answer(ExternalWriteReportUcDef, ok({ recorded: true }));
    await chat.say('  ');
    await chat.say('ю'.repeat(1001));

    expect(chat.text()).toContain('Символов должно быть не больше 1000');
    expect(sent(chat.ucs)).toEqual([]);

    await chat.say('ю'.repeat(1000));
    expect(sent(chat.ucs)).toMatchObject([{ text: 'ю'.repeat(1000) }]);
  });
});

describe('связь оборвалась на отправке', () => {
  const lost = async () => {
    const all = await start();
    all.chat.loseAnswer(
      ExternalWriteReportUcDef,
      () => all.put('Починил кран'),
      { recorded: true },
    );
    await all.chat.say('Починил кран');
    return all;
  };

  it('написанное цело, «Отправить» приводит к той же записи', async () => {
    const { chat } = await lost();

    expect(chat.text()).toContain(DOWN);
    expect(chat.text()).toContain('Починил кран');

    await chat.press('✅ Отправить');

    expect(chat.text()).toStartWith('Записано.');
    expect(sent(chat.ucs)).toMatchObject([
      { reportId: NEW },
      { reportId: NEW },
    ]);
  });

  it('текст изменён — открыта запись, какой она записана', async () => {
    const { chat } = await lost();
    await rewrite(chat, 'Починил два крана');

    expect(chat.text()).toStartWith('Прошлая отправка уже принята.\n\nЗапись');
    expect(chat.text()).toEndWith('Сделано: Починил кран');
  });

  it('первая ещё идёт — те же место и день, id прежний', async () => {
    const { chat } = await lost();
    chat.ucs.answer(ExternalWriteReportUcDef, taken('in_progress'));
    await chat.press('✅ Отправить');

    expect(chat.text()).toStartWith('Прошлая отправка ещё идёт.');
    expect(chat.text()).toContain('Где: Бюро\nКогда: сегодня, 27 дек.');

    chat.ucs.answer(ExternalWriteReportUcDef, ok({ recorded: false }));
    await chat.press('Записать');
    await chat.say('Починил кран');
    const ids = sent(chat.ucs).map(
      (input) => (input as { reportId: string }).reportId,
    );
    expect(ids).toEqual([NEW, NEW, NEW]);
  });
});

const LEAVE = 'Нажми «Отмена» и выбери другое место.';

describe('polis отказал: сказано просто, написанное цело', () => {
  const refusals: [string, DomainError, string][] = [
    [
      'человек вышел, пока писал',
      CoreErrors.ACCESS_DENIED.make({ rule: 'canWrite', denyMessage: 'Нет.' }),
      `Ты здесь больше не состоишь. ${LEAVE}`,
    ],
    [
      'место закрыли давно',
      ReportErrors.DAY_LATE.make({ latest: '2026-12-20' }),
      'За этот день сюда уже не записать: место закрыли раньше. Нажми «Отмена» и выбери день пораньше или другое место.',
    ],
    [
      'у цели сменился полис',
      ReportErrors.GOAL_ELSEWHERE.make({ polisId: testUuid('другой') }),
      `Цель теперь в другом полисе. ${LEAVE}`,
    ],
    [
      'цель стала проектом',
      ProjectErrors.HAS_OWN_POLIS.make({ ownPolisId: testUuid('свой') }),
      `У этой цели теперь свой полис. ${LEAVE}`,
    ],
    [
      'цели нет',
      ProjectErrors.NOT_FOUND.make({ projectId: REPAIR.projectId }),
      `Этой цели больше нет. ${LEAVE}`,
    ],
    [
      'полис отдали другому приложению',
      PolisErrors.OWNER_APP_OTHER.make({ ownerApp: 'school' }),
      `Здесь записи ведут в другом приложении. ${LEAVE}`,
    ],
    [
      'полиса нет',
      PolisErrors.NOT_FOUND.make({ polisId: BURO }),
      'Этого места больше нет.',
    ],
    [
      'id занят',
      ReportErrors.ID_TAKEN.make({ reportId: NEW }),
      'Эта запись уже есть, она в «Сделано мной». Новую начни оттуда.',
    ],
    [
      'запись успели стереть',
      ReportErrors.ERASED.make(),
      'Эту запись уже стёрли. Новую начни из «Сделано мной».',
    ],
  ];

  it.each(refusals)('%s', async (_, error, words) => {
    const { chat } = await start(ready);
    chat.ucs.answer(ExternalWriteReportUcDef, refusal(error));
    await chat.say('Починил кран');

    expect(chat.text()).toContain(words);
    expect(chat.text()).toContain('Починил кран');
    expect(chat.labels()).toContain('✅ Отправить');
  });

  it('слова есть у каждого отказа операции', () => {
    const known = [
      ...ExternalWriteReportUcDef.errors,
      CoreErrors.ACCESS_DENIED,
      CoreErrors.SERVICE_UNAVAILABLE,
    ].filter(({ code }) => NewReportView.caught(code) === undefined);

    expect(known.map(({ code }) => code)).toEqual([]);
  });

  it('незнакомо — слова платформы, «Отправить» шлёт то же', async () => {
    const { chat } = await start();
    chat.ucs.answer(ExternalWriteReportUcDef, unknown());
    await chat.say('Починил кран');

    expect(chat.text()).toContain(CoreErrors.SERVICE_REFUSED.label);
    expect(chat.text()).not.toContain('не открывается');
    expect(chat.text()).toContain('Починил кран');

    await chat.press('✅ Отправить');
    const [first, ...again] = sent(chat.ucs);
    expect(again).toEqual([first]);
  });

  it('вышел из формы — место можно выбрать заново', async () => {
    const { chat } = await start(ready);
    chat.ucs.answer(
      ExternalWriteReportUcDef,
      refusal(ReportErrors.GOAL_ELSEWHERE.make({ polisId: testUuid('др') })),
    );
    await chat.say('Починил кран');
    await chat.press('❌ Отмена');
    await chat.press('Отменить');
    await chat.press('Другое место');

    expect(chat.text()).toContain('К какой цели?');
  });
});

describe('чтение не удалось', () => {
  it.each([
    ['listPolises', ExternalListPolisesUcDef],
    ['getPolis', ExternalGetPolisUcDef],
    ['listPersonParticipations', ExternalListPersonParticipationsUcDef],
    ['listProjects', ExternalListProjectsUcDef],
  ])('%s: ни пустого, ни неполного списка', async (_, uc) => {
    const garden = withGoal();
    garden.kit.ucs.answer(uc, unknown());
    expect((await garden.open(at())).look()).toEqual({
      text: 'Сейчас не открывается. Попробуй позже.',
      labels: ['Повторить', 'В начало'],
    });

    garden.kit.ucs.answer(uc, down());
    expect((await garden.open(at())).look().text).toBe(DOWN);
  });
});
