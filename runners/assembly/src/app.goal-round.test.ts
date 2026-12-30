import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  type Caller,
  type Identified,
  SystemCaller,
  Trace,
  UserCaller,
} from 'dmg-core';
import { FeedEndpoint, MemoryFeed } from 'dmg-core/app';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from './app';

// SC-4 анкет: цель принята, и приложение спрашивает тех, кто её делал, — от
// приёмки до стирания, как в прогоне u7-dev. Всё настоящее, кроме модели и
// людей; каждый вызов — новое приложение, как новый процесс.

const APP = 'u7-dev';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2027, 0, 11, 9);
const WEEK = 7 * DAY;
const names = ['Асель', 'Марат', 'Данияр', 'Инна', 'Дина', 'Костя'] as const;
type Name = (typeof names)[number];
const id = (name: string) => testUuid(name);
const people = names.map((name, at) =>
  person({ uuid: id(name), name, telegramId: 1 + at }),
);
const makers = ['Марат', 'Данияр', 'Инна', 'Дина'] as const;

const dir = useTempDir('app-goal-round-');
let feed: MemoryFeed;
let bus: Bun.Server<undefined>;
let now: number;
beforeEach(() => {
  now = T0;
  feed = new MemoryFeed({ clock: Date.now });
  const { handle } = new FeedEndpoint({ feed, logger: new MemoryLogger() });
  const local = { hostname: '127.0.0.1', port: 0 };
  bus = Bun.serve({ ...local, fetch: handle });
});
afterEach(async () => {
  await bus.stop(true);
});

const app = () =>
  new App(
    {
      ...{ mode: 'test', dataDir: dir().path, users: { people } },
      feedUrl: `http://127.0.0.1:${bus.port}`,
      // Без модели итог дня не собирают; одна запись обходится без неё.
      model: { url: 'http://127.0.0.1:1', name: 'm', key: 'k' },
    },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => now },
  );
const alone = new SystemCaller<Identified>({
  ...{ module: 'goals', kind: 'job', name: 'ask' },
});
const as = (name: Name) => new UserCaller<Identified>({ uuid: id(name) });
const send = (path: string, input: object, by: Caller<Identified>) => {
  const [module = '', uc = ''] = path.split('.');
  const channel = { name: APP };
  const trace = Trace.fromRequest({ requestId: crypto.randomUUID(), channel });
  return app().dispatchByName(module, { uc, input }, by, trace);
};
const act = async <T = unknown>(
  path: string,
  input: object,
  by: Caller<Identified> = as('Асель'),
) => expectOk(await send(path, input, by)) as T;
const ask = <T = unknown>(
  uc: string,
  input: object,
  by: Caller<Identified> = alone,
) => act<T>(`questionnaires.${uc}`, input, by);

const choice = (code: string, text: string, options: readonly object[]) => ({
  ...{ code, text, kind: 'choice', options },
});
const words = (code: string, text: string) => ({ code, text, kind: 'words' });
const option = (code: string, label: string, more: object = {}) => ({
  ...{ code, label, ...more },
});
/** Род вклада: по нему ответы сложат у человека. */
const trait = (code: string, label: string) => ({
  trait: { axis: option('talent', 'Талант'), subcategory: option(code, label) },
});
const thanks = (code: string, questions: readonly object[]) => ({
  ...{ code, about: 'people', pick: true, questions },
  canAdd: { as: option('nearby', 'работали вместе') },
});
const sheets = [
  {
    code: 'maker',
    parts: [
      thanks('near', [
        words('result', 'Что получилось благодаря этому человеку?'),
        words('helped', 'Чем помог лично тебе?'),
        {
          ...choice('fit', 'В чём он силён?', [
            option('people', 'С людьми', trait('people', 'С людьми')),
            option('depth', 'В глубину', trait('depth', 'В глубину')),
          ]),
          ...{ min: 1, max: 2 },
        },
      ]),
      { code: 'mine', about: 'self', questions: [words('own', 'А ты?')] },
      {
        ...{ code: 'work', about: 'occasion' },
        questions: [words('next', 'Что в следующий раз иначе?')],
      },
    ],
  },
  {
    code: 'customer',
    parts: [
      {
        ...{ code: 'work', about: 'occasion' },
        questions: [
          choice('changed', 'Что изменилось?', [
            option('yes', 'Изменилось', { clarify: true }),
            option('early', 'Пока рано судить'),
          ]),
          words('next', 'Что дальше?'),
        ],
      },
      thanks('thanks', [words('why', 'За что спасибо?')]),
    ],
  },
];
const others = (whose: Name | undefined) =>
  makers
    .filter((name) => name !== whose)
    .map((name) => ({
      ...{ personId: id(name), as: option('maker', 'делал вместе') },
    }));
const asked = [
  ...makers.map((name) => ({
    ...{ askedId: id(`by-${name}`), personId: id(name), sheet: 'maker' },
    people: { near: others(name) },
    task: { kind: 'goal.asked', text: 'Расскажи, как делали', refs: {} },
  })),
  {
    ...{ askedId: id('by-Гульнара'), personId: id('Марат') },
    ...{ sheet: 'customer', people: { thanks: others(undefined) } },
    wordsOf: { name: 'Гульнара' },
    task: { kind: 'goal.customer', text: 'Спроси Гульнару', refs: {} },
  },
];

/** Сказать за строку: место и слова или выбор. */
const say = (row: string, by: Name, place: object, said: object) =>
  ask('saveAnswer', { askedId: id(`by-${row}`), ...place, said }, as(by));
const near = (name: Name, question = 'result') => ({
  ...{ part: 'near', personId: id(name), question },
});
const finish = (row: string, by: Name) =>
  ask('finishAnswer', { askedId: id(`by-${row}`) }, as(by));
const pick = (row: string, by: Name, part: string, list: readonly string[]) =>
  send(
    'questionnaires.markPeople',
    { askedId: id(`by-${row}`), part, personIds: list.map(id) },
    as(by),
  );
const tasksOf = (name: Name) =>
  act<object[]>('projects.listPersonTasks', { personId: id(name) });
const jobs = async () => {
  const done = Object.values(await app().runJobs());
  expect(done.every((res) => res?.ok)).toBe(true);
};

type About = {
  items: {
    author: { personId?: string; name?: string };
    recordedBy?: string;
    asked: number;
    answered: number;
    erasedAt?: number;
    said: { part: string; words?: string }[];
  }[];
};
const about = (name: Name) =>
  ask<About>('listPersonAnswers', { personIds: [id(name)] });

/** Вести о кругах; пусто — шина ещё не слышала ни одной. */
const heard = async () => {
  const page = await feed
    .from('polis')
    .read(APP, null)
    .catch(() => undefined);
  if (page?.kind !== 'page') return [];
  return page.events
    .map(({ envelope }) => envelope as { name: string })
    .filter(({ name }) => name.startsWith('questionnaires.'));
};

describe('App: анкета после принятой цели', () => {
  it('от приёмки до стирания — по шагам', async () => {
    // Компания, цель, у каждого своя задача в ней; работу приняли.
    const basis = 'так решили';
    const made = { name: 'Мастерская', leaderId: id('Асель'), basis };
    const { polisId } = await act<{ polisId: string }>('polis.registerPolis', {
      ...{ ...made, ownerApp: APP },
    });
    const goal = { result: 'Сайт работает', managerId: id('Асель') };
    const outer = await act<{ projectId: string }>('projects.createProject', {
      ...{ polisId, name: 'Запуск', customer: 'Клиника', ...goal },
    });
    const { projectId } = await act<{ projectId: string }>('projects.addGoal', {
      ...{ goalId: outer.projectId, name: 'Сайт', ...goal },
    });
    await act('projects.startGoal', { projectId });
    const ready = { ready: 'Готово', where: 'сайт' };
    await act('projects.submitGoal', { projectId, ...ready });
    const taken = { words: 'Да', basis: 'customer', saidBy: 'Гульнара' };
    await act('projects.acceptGoal', { projectId, ...taken });
    const daysOf = (whose: object) =>
      act('reports.listReports', {
        ...{ ...whose, from: '2027-01-11', to: '2027-01-20' },
        timeZone: 'Asia/Oral',
      });
    const seen = async () => ({
      goal: await act('projects.getProject', { projectId }),
      history: await act('history.getHistory', { objectId: projectId }),
      company: await act('history.getHistory', { objectId: polisId }),
      goalDays: await daysOf({ goalId: projectId }),
      companyDays: await daysOf({ polisId }),
    });
    const before = await seen();

    // 1. Сам собой круг не открылся.
    expect(await ask('listRounds', {})).toMatchObject({ items: [] });
    for (const name of makers) expect(await tasksOf(name)).toEqual([]);

    // 2. Открыли и повторили: пять задач, у Марата две.
    const roundId = id('goal-round');
    const round = {
      ...{ roundId, polisId, sheets, asked, expiresAt: T0 + WEEK },
      occasion: {
        ...{ kind: 'goal', key: projectId, label: 'Сайт', goalId: projectId },
      },
    };
    expect(await ask('openRound', round)).toEqual({ opened: true });
    expect(await ask('openRound', round)).toEqual({ opened: false });
    const counts = async () =>
      (await Promise.all(makers.map(tasksOf))).map(({ length }) => length);
    expect(await counts()).toEqual([2, 1, 1, 1]);

    // 3. Незнакомый сервису людей — отказ, отмеченные целы.
    expectOk(await pick('Инна', 'Инна', 'near', ['Марат', 'Дина']));
    const wrong = await pick('Инна', 'Инна', 'near', [
      'Марат',
      'Дина',
      'Никто',
    ]);
    expectErr(wrong, 'ANSWER_PERSON_UNKNOWN');
    const mine = { askedId: id('by-Инна') };
    expect(await ask('getMyAnswer', mine, as('Инна'))).toMatchObject({
      answer: { picked: { near: [id('Марат'), id('Дина')] } },
    });

    // 4. Костю не спрашивали, а добавить его можно.
    expectOk(await pick('Инна', 'Инна', 'near', ['Марат', 'Дина', 'Костя']));
    for (const name of ['Марат', 'Дина', 'Костя'] as const)
      await say('Инна', 'Инна', near(name), { words: `Инна — ${name}` });
    await say('Инна', 'Инна', near('Дина', 'fit'), { options: ['depth'] });
    const own = { part: 'mine', question: 'own' };
    await say('Инна', 'Инна', own, { words: 'Инна о себе' });
    await finish('Инна', 'Инна');
    expect(await counts()).toEqual([2, 1, 0, 1]);

    // 5. Марат — за себя, потом со слов Гульнары: спасибо Инне и ему самому.
    await say('Марат', 'Марат', own, { words: 'Марат о себе' });
    await finish('Марат', 'Марат');
    const early = { options: ['early'] };
    const changed = { part: 'work', question: 'changed' };
    await say('Гульнара', 'Марат', changed, early);
    const both = ['Инна', 'Марат'] as const;
    expectOk(await pick('Гульнара', 'Марат', 'thanks', both));
    for (const name of both) {
      const place = { part: 'thanks', personId: id(name), question: 'why' };
      await say('Гульнара', 'Марат', place, { words: `Гульнара — ${name}` });
    }
    await finish('Гульнара', 'Марат');
    expect(await counts()).toEqual([0, 1, 0, 1]);

    // 6. Дина не закончила, Данияр не начал: слов не видит никто, кроме автора.
    expectOk(await pick('Дина', 'Дина', 'near', ['Данияр']));
    await say('Дина', 'Дина', near('Данияр'), { words: 'Дина — Данияр' });
    await jobs();
    const opened = await ask('getRound', { roundId }, as('Дина'));
    expect(JSON.stringify(opened)).not.toContain('Инна —');
    expect(await about('Дина')).toMatchObject({ items: [] });
    const drafts = await ask(
      'getMyAnswer',
      { askedId: id('by-Дина') },
      as('Дина'),
    );
    expect(JSON.stringify(drafts)).toContain('Дина — Данияр');

    // 7. Неделя вышла: конец один, весть одна, задачи сняты.
    now = T0 + WEEK;
    await jobs();
    await jobs();
    expect(await counts()).toEqual([0, 0, 0, 0]);
    const stop = app().startSending();
    for (let tries = 0; (await heard()).length === 0 && tries < 100; tries++)
      await Bun.sleep(50);
    const notices = await heard();
    await stop?.();
    expect(notices).toMatchObject([
      {
        name: 'questionnaires.round.closed',
        payload: { roundId, polisId, app: APP },
      },
    ]);

    // 8–9. О Дине и о Косте — слова Инны; о Данияре черновика не видно.
    const dina = await about('Дина');
    expect(dina.items).toMatchObject([
      {
        author: { personId: id('Инна') },
        said: [{ words: 'Инна — Дина' }, { question: 'fit' }],
      },
    ]);
    const kostya = await about('Костя');
    expect(kostya.items).toMatchObject([{ said: [{ words: 'Инна — Костя' }] }]);
    expect(await about('Данияр')).toMatchObject({ items: [] });

    // 10. О Марате спасибо от Гульнары, записал он сам; это не слова о себе.
    const marat = (await about('Марат')).items;
    expect(marat).toHaveLength(3);
    const byCustomer = marat.find(({ author }) => author.name === 'Гульнара');
    expect(byCustomer).toMatchObject({
      recordedBy: id('Марат'),
      said: [{ part: 'thanks', words: 'Гульнара — Марат' }],
    });

    // 11. Круг: спросили 5, ответили 3; слова о самом деле — здесь.
    const read = await ask<{ answers: object[] }>('getRound', { roundId });
    expect(read).toMatchObject({ asked: 5, answered: 3 });
    expect(JSON.stringify(read.answers)).toContain('"early"');

    // 12. Марат стёр слова Гульнары: пометка осталась, прежнее — в круге.
    const hers = { askedId: id('by-Гульнара') };
    await ask('eraseAnswer', hers, as('Марат'));
    const after = (await about('Марат')).items.find(
      ({ author }) => author.name === 'Гульнара',
    );
    expect(after).toMatchObject({
      ...{ recordedBy: id('Марат'), said: [], erasedAt: now },
    });
    const kept = await ask('getRound', { roundId });
    expect(kept).toMatchObject({ asked: 5, answered: 3 });
    expect(JSON.stringify(kept)).toContain('Гульнара — Марат');

    // 13. Цель, «История» и итог дня — как сразу после приёмки.
    expect(await seen()).toEqual(before);
    const report = { polisId, day: '2027-01-18', text: 'Поправили форму' };
    await act('reports.writeReport', { reportId: id('report'), ...report });
    now += DAY;
    await jobs();
    const { summaries } = await act<{ summaries: { id: string }[] }>(
      'reports.listDaySummaries',
      { polisId, from: '2027-01-11', to: '2027-01-20' },
    );
    expect(summaries).toHaveLength(1);
    const { entered } = await act<{ entered: object[] }>(
      'reports.listSummaryEntries',
      { summaryId: summaries[0]?.id },
    );
    expect(entered).toMatchObject([{ words: { text: 'Поправили форму' } }]);
    // Обычно секунда, но записей на диск — десятки: занят он соседями — дольше 20.
  }, 60_000);
});
