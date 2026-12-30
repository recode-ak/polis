import { afterEach, describe, expect, it } from 'bun:test';
import { type Identified, ok } from 'dmg-core';
import {
  ApiApp,
  EventSubscriber,
  FeedReader,
  InProcEventBus,
  JsonFile,
  MemoryFeed,
} from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  MemoryLogger,
  TEST_NOW,
  testAppContext,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { consumer } from './consumer.fixture';
import {
  closeDueRounds,
  polis,
  polisEvents,
  projects,
  questionnaires,
} from './index';
import { LiveService } from './live-service.fixture';
import { RoundNoticeEvents } from './questionnaires';

// Путь приложения: спросило, люди ответили, последнее «Готово» закрыло круг,
// пришла весть. По сети и в памяти — одинаково.

const [ANNA, VERA] = [testUuid(1), testUuid(2)];
const SCHOOL = 'open-school' as const;
const POLIS = testUuid('polis');
const ROUND = testUuid('round');
const [BY_ANNA, BY_VERA] = [testUuid('by-anna'), testUuid('by-vera')];
const NAMES = [
  { personId: ANNA, name: 'Анна' },
  { personId: VERA, name: 'Вера' },
];

const dir = useTempDir('open-polis-questionnaires-');
let service: LiveService | undefined;
afterEach(async () => {
  await service?.down();
  service = undefined;
});

const live = async (feed?: MemoryFeed) => {
  const people = NAMES.map(({ personId: uuid, name }, at) =>
    person({ uuid, name, telegramId: at + 1 }),
  );
  service = new LiveService(dir().path, { people }, feed);
  const made = await service.act(ANNA, 'registerPolis', {
    ...{ name: 'Школа', leaderId: ANNA, basis: 'Пример', ownerApp: SCHOOL },
  });
  const { polisId } = made as { polisId: string };
  return { polisId, url: service.url };
};
const onService = async () => {
  const { polisId, url } = await live();
  const { setNow, closeDueRounds } = service as LiveService;
  return {
    ...{ polisId, school: consumer({ url, app: SCHOOL }), setNow },
    settle: closeDueRounds.bind(service),
  };
};
const inMemory = async () => {
  const [leader, vera] = NAMES as [(typeof NAMES)[0], (typeof NAMES)[0]];
  const about = { polisId: POLIS, name: 'Школа', ownerApp: SCHOOL };
  const members = [{ ...vera, voice: false }];
  const companies = [{ ...about, leader, members }];
  const source = { companies, app: SCHOOL };
  const school = consumer(source);
  return {
    ...{ polisId: POLIS, school, setNow: school.setNow },
    settle: () => closeDueRounds(source),
  };
};

const words = { code: 'case', text: 'Как неделя?', kind: 'words' };
const steps = {
  ...{ code: 'steps', text: 'Держит слово?', kind: 'choice' },
  options: [
    { code: 'always', label: 'Всегда' },
    { code: 'never', label: 'Никогда' },
  ],
};
/** Вера отвечает об Анне и о неделе, Анна — о себе. */
const roundIn = (polisId: string) => ({
  ...{ roundId: ROUND, polisId, refs: { group: 'g1' } },
  occasion: { kind: 'week', key: 'w1', label: 'Первая неделя' },
  sheets: [
    {
      code: 'mentor',
      parts: [
        { code: 'people', about: 'people', questions: [steps] },
        { code: 'week', about: 'occasion', questions: [words] },
      ],
    },
    {
      code: 'student',
      parts: [{ code: 'me', about: 'self', questions: [words] }],
    },
  ],
  asked: [
    {
      ...{ askedId: BY_VERA, personId: VERA, sheet: 'mentor' },
      people: {
        people: [{ personId: ANNA, as: { code: 'student', label: 'студент' } }],
      },
      task: { kind: 'round.mentor', text: 'О студентах', refs: {} },
    },
    {
      ...{ askedId: BY_ANNA, personId: ANNA, sheet: 'student' },
      task: { kind: 'round.student', text: 'О себе', refs: {} },
    },
  ],
});
const aboutAnna = {
  ...{ part: 'people', personId: ANNA, question: 'steps' },
  said: { options: ['always'] },
};
const aboutWeek = { part: 'week', question: 'case', said: { words: 'Ровно' } };

type School = ReturnType<typeof consumer>;
const M = 'questionnaires';
const tasksOf = async (school: School, personId: string) => {
  const input = { personId };
  const res = await school.ask('projects', 'listPersonTasks', input);
  return expectOk(res) as { kind?: string }[];
};

describe.each([
  ['живой сервис', onService],
  ['в памяти', inMemory],
] as const)('%s: анкеты', (_name, open) => {
  it('путь целиком: спросили двоих — ответили — круг закрыт, задач нет', async () => {
    const { polisId, school } = await open();
    const round = roundIn(polisId);
    const seen = async () =>
      expectOk(await school.ask(M, 'getRound', { roundId: ROUND })) as object;

    const opened = await school.alone(M, 'openRound', round);
    expect(expectOk(opened)).toEqual({ opened: true });
    const again = await school.alone(M, 'openRound', round);
    expect(expectOk(again)).toEqual({ opened: false });
    expect(JSON.stringify(await tasksOf(school, VERA))).toContain(BY_VERA);

    for (const said of [aboutAnna, aboutWeek]) {
      const input = { askedId: BY_VERA, ...said };
      expectOk(await school.ask(M, 'saveAnswer', input, VERA));
    }
    const mine = { askedId: BY_VERA };
    const answer = expectOk(await school.ask(M, 'getMyAnswer', mine, VERA));
    expect(answer).toMatchObject({
      ...{ askedId: BY_VERA, round: { roundId: ROUND, app: SCHOOL } },
      answer: { state: 'started', left: 0, steps: [aboutAnna, aboutWeek] },
    });
    // До конца круга слов не отдаёт никто, кроме getMyAnswer.
    for (const uuid of [undefined, ANNA, VERA]) {
      const input = { roundId: ROUND };
      const res = expectOk(await school.ask(M, 'getRound', input, uuid));
      expect(res).toMatchObject({ asked: 2, answered: 0 });
      expect(JSON.stringify(res)).not.toMatch(/Ровно|answers|finishedAt/);
    }
    const alien = await school.ask(M, 'getMyAnswer', mine, ANNA);
    expectErr(alien, 'ANSWER_NOT_ASKED');

    const first = await school.ask(M, 'finishAnswer', mine, VERA);
    expect(expectOk(first)).toEqual({ roundClosed: false, answered: true });
    expect(await tasksOf(school, VERA)).toEqual([]);
    expect(await seen()).toMatchObject({ asked: 2, answered: 1 });
    const last = { askedId: BY_ANNA };
    const done = await school.ask(M, 'finishAnswer', last, ANNA);
    expect(expectOk(done)).toEqual({ roundClosed: true, answered: false });
    expect(await tasksOf(school, ANNA)).toEqual([]);
    expect(await seen()).toMatchObject({
      closed: { by: 'all' },
      answers: [
        { askedId: BY_VERA, answered: true, said: [aboutAnna, aboutWeek] },
        { askedId: BY_ANNA, answered: false, said: [] },
      ],
      ownWords: [],
    });
    // Весть — шине, а не реакциям приложения.
    expect(school.published).toEqual([]);
  });

  it('лист с отметкой, веткой и обязательным: путь ведёт polis', async () => {
    const { polisId, school } = await open();
    const base = roundIn(polisId);
    const part = {
      ...{ code: 'thanks', about: 'people', pick: true },
      canAdd: { as: { code: 'other', label: 'другой' } },
      questions: [
        { ...steps, required: true },
        { ...words, showIf: [{ question: 'steps', options: ['never'] }] },
      ],
    };
    const alone = {
      ...base,
      sheets: [{ code: 'mentor', parts: [part] }],
      asked: base.asked.slice(0, 1).map((each) => ({ ...each, people: {} })),
    };
    expectOk(await school.alone(M, 'openRound', alone));
    const mine = { askedId: BY_VERA };
    const act = (uc: string, input: object = {}) =>
      school.ask(M, uc, { ...mine, ...input }, VERA);

    const lost = { part: 'thanks', personIds: [ROUND] };
    const unknown = await act('markPeople', lost);
    expect(expectErr(unknown, 'ANSWER_PERSON_UNKNOWN').payload).toEqual({
      personId: ROUND,
    });
    expectErr(await act('finishAnswer'), 'ANSWER_NOT_WHOLE');
    const marked = await act('markPeople', { ...lost, personIds: [ANNA] });
    expect(expectOk(marked)).toMatchObject({
      ...{ picked: { thanks: [ANNA] }, left: 1 },
    });
    const place = { part: 'thanks', personId: ANNA };
    const never = {
      ...{ ...place, question: 'steps', said: { options: ['never'] } },
    };
    const saved = await act('saveAnswer', never);
    expect(expectOk(saved)).toMatchObject({ left: 1 });
    const why = { ...place, question: 'case' };
    const skipped = { ...why, said: { skipped: true } };
    expect(expectOk(await act('saveAnswer', skipped))).toMatchObject({
      left: 0,
    });
    expect(expectOk(await act('finishAnswer'))).toEqual({
      ...{ roundClosed: true, answered: true },
    });
    const read = await school.ask(M, 'getRound', { roundId: ROUND });
    expect(expectOk(read)).toMatchObject({ answers: [{ said: [never] }] });
  });

  it('срок: ход виден приложению; вышел — круг закрыт при чтении, задачи снимает прогон', async () => {
    const { polisId, school, setNow, settle } = await open();
    const expiresAt = TEST_NOW + 1000;
    const round = { ...roundIn(polisId), expiresAt };
    expectOk(await school.alone(M, 'openRound', round));
    const said = { askedId: BY_VERA, ...aboutAnna };
    expectOk(await school.ask(M, 'saveAnswer', said, VERA));
    const progress = async () =>
      expectOk(await school.alone(M, 'listRoundProgress', {}));
    expect(await progress()).toEqual({
      items: [
        {
          ...{ roundId: ROUND, polisId, occasion: round.occasion },
          ...{ refs: round.refs, openedAt: TEST_NOW, expiresAt },
          asked: [
            {
              ...{ askedId: BY_VERA, personId: VERA, state: 'started' },
              ...{ lastSavedAt: TEST_NOW, left: 1 },
            },
            { askedId: BY_ANNA, personId: ANNA, state: 'new', left: 1 },
          ],
        },
      ],
    });
    await settle();
    expect(await tasksOf(school, VERA)).toHaveLength(1);

    setNow(expiresAt);
    const input = { roundId: ROUND };
    const closed = { by: 'expired', at: expiresAt };
    const seen = await school.ask(M, 'getRound', input);
    expect(expectOk(seen)).toMatchObject({ closed, answered: 0 });
    const late = { askedId: BY_VERA };
    const res = await school.ask(M, 'finishAnswer', late, VERA);
    expect(expectErr(res, 'ROUND_CLOSED').payload).toEqual({
      ...{ by: 'expired', closedAt: expiresAt },
    });
    expect(await progress()).toEqual({ items: [] });
    await settle();
    expect(await tasksOf(school, VERA)).toEqual([]);
    expect(await tasksOf(school, ANNA)).toEqual([]);
  });

  it('приложение закрыло круг раньше: причина видна, задачи сняты', async () => {
    const { polisId, school } = await open();
    expectOk(await school.alone(M, 'openRound', roundIn(polisId)));
    const input = { roundId: ROUND, reason: 'Занятия отменены' };
    const res = await school.alone(M, 'closeRound', input);
    expect(expectOk(res)).toEqual({ closed: true });
    const read = await school.ask(M, 'getRound', { roundId: ROUND });
    const closed = { by: 'app', reason: 'Занятия отменены' };
    expect(expectOk(read)).toMatchObject({ closed });
    expect(await tasksOf(school, ANNA)).toEqual([]);
  });
});

it('прогнать задания у источника, который никуда не отдан, — ошибка теста', () => {
  expect(closeDueRounds({ companies: [] })).rejects.toThrow('источником');
});

it('по сети: весть о конце круга приходит приложению, и ровно одна', async () => {
  const feed = new MemoryFeed({ clock: Date.now });
  const { polisId, url } = await live(feed);
  const source = { url, app: SCHOOL };
  const { app } = testAppContext();
  const logger = new MemoryLogger();
  const context = { ...app, logger, bus: new InProcEventBus(logger) };
  const api = new ApiApp<Identified>(context, [
    ...[polis<Identified>(source), projects<Identified>(source)],
    questionnaires(source),
  ]);
  const heard: object[] = [];
  const subscriber = new EventSubscriber(context, 'bot');
  subscriber.on(RoundNoticeEvents.closed, async ({ payload }) => {
    heard.push(payload);
  });
  const reader = new FeedReader({
    ...{ app: SCHOOL, api, context, feed },
    publishers: [
      {
        ...polisEvents,
        progress: new JsonFile(dir().file('feed.json')),
        resync: async () => ok(),
      },
    ],
  });
  await reader.catchUp();
  const school = consumer(source);
  expectOk(await school.alone(M, 'openRound', roundIn(polisId)));
  const finish = async (askedId: string, uuid: string) =>
    expectOk(await school.ask(M, 'finishAnswer', { askedId }, uuid));
  await finish(BY_VERA, VERA);
  await reader.catchUp();
  expect(heard).toEqual([]);

  await finish(BY_ANNA, ANNA);
  await finish(BY_ANNA, ANNA);
  await finish(BY_VERA, VERA);
  await reader.catchUp();
  await reader.catchUp();
  subscriber.close();
  expect(heard).toEqual([{ app: SCHOOL, roundId: ROUND, polisId }]);
});
