import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { useTempDir } from 'dmg-core/testing';
import {
  ANN,
  agent,
  human,
  MINUTE,
  ModelServer,
  OLEG,
  type Row,
  SessionStand,
} from './session-stand.fixture';

// Приёмка Ф2 целиком: файлы сессий → `call` → `jobs` → сводка, запись и
// скрытие. Правила счёта — в домене; здесь — что они доходят до ответа.

const START = Date.UTC(2027, 0, 11, 9);
const NOW = START + 600 * MINUTE;
const at = (minute: number) => START + minute * MINUTE;

const dir = useTempDir('project-work-');
let model: ModelServer;
beforeEach(() => {
  model = new ModelServer();
  model.answer = (body) => ({
    topic: body.includes('Проект: school') ? 'Меню' : 'Вход',
    phrase: 'Работает',
  });
});
afterEach(() => model.stop());

type World = { stand: SessionStand; polis: string; school: string };
const world = async (name: string): Promise<World> => {
  const stand = new SessionStand(dir().file(`${name}/data`), model, NOW);
  const { polisId } = await stand.act('polis.registerPolis', {
    name: 'u7',
    leaderId: ANN,
    basis: 'так решили',
  });
  const polis = await stand.project(polisId, 'polis');
  return { stand, polis, school: await stand.project(polisId, 'school') };
};
const text = (list: readonly Row[]) => list.map((row) => row(START)).join('');
/** Две реплики через полчаса, агент — после каждой. */
const pair = (minute: number, repo: string) => [
  human(minute, 'раз'),
  agent(minute + 1, repo),
  human(minute + 30, 'два'),
  agent(minute + 31, repo),
];
type Time = Record<
  'human' | 'replies' | 'remote' | 'shared' | 'agents',
  number
>;
/** Время — в минутах; реплики считаются штуками. */
const minutes = ({ replies, ...time }: Time): Time => ({
  replies,
  human: time.human / MINUTE,
  remote: time.remote / MINUTE,
  shared: time.shared / MINUTE,
  agents: time.agents / MINUTE,
});
const summary = ({ stand }: World, projectId: string, period: object = {}) =>
  stand.read('labor.getProjectWork', { projectId, ...period });

describe('часы', () => {
  /** Ходы: два проекта, чужое посреди, канал, агент один, реплика в конце. */
  const turns: Row[][] = [
    [human(0, 'почини вход'), agent(3, 'polis')],
    [human(5, 'посмотри чужое'), agent(6, 'alien')],
    [human(10, 'теперь меню', 'channel'), agent(12, 'school')],
    [human(25, 'и вход'), agent(26, 'polis'), agent(40, 'polis')],
    [agent(70, 'polis'), agent(80, 'polis')],
    [human(90, 'меню'), agent(91, 'school')],
  ];

  it('сессия целиком и по одному ходу — часы одни, и когда реплика другого проекта дошла позже записи', async () => {
    const parts = turns.map((turn) => text(turn));
    const [whole, pieces] = [await world('whole'), await world('pieces')];
    await whole.stand.settle('s', parts.join(''));

    await pieces.stand.settle('s', parts[0] ?? '');
    // Записана единственная реплика: времени человека она ещё не даёт.
    const early = await summary(pieces, pieces.polis);
    expect(minutes(early.time)).toMatchObject({ human: 0, agents: 3 });
    for (let i = 2; i <= parts.length; i++) {
      await pieces.stand.settle('s', parts.slice(0, i).join(''));
    }

    const expected = {
      polis: { human: 20, replies: 2, remote: 0, shared: 0, agents: 10 },
      school: { human: 30, replies: 2, remote: 15, shared: 0, agents: 0 },
    };
    for (const one of [whole, pieces]) {
      const { polis, school } = one;
      expect(minutes((await summary(one, polis)).time)).toEqual(expected.polis);
      expect(minutes((await summary(one, school)).time)).toEqual(
        expected.school,
      );
    }
  });

  it('два проекта в одно время — у обоих помечено; ночь трёх агентов — одна ночь', async () => {
    const both = await world('both');
    const { stand, polis, school } = both;
    await stand.settle('a', text(pair(0, 'polis')));
    await stand.settle('b', text(pair(10, 'school')));
    const night = Array.from({ length: 49 }, (_, i) =>
      agent(120 + i * 10, 'polis'),
    );
    for (const name of ['n1', 'n2', 'n3'])
      await stand.settle(name, text(night));

    const [ours, theirs] = [
      await summary(both, polis),
      await summary(both, school),
    ];
    expect(minutes(ours.time)).toEqual({
      human: 30,
      replies: 2,
      remote: 0,
      shared: 10,
      agents: 480,
    });
    expect(minutes(theirs.time)).toMatchObject({ human: 30, shared: 10 });

    const works = await stand.read('labor.listWork', { projectId: polis });
    const { workId } = works.at(-1);
    const work = await stand.read('labor.getWork', { workId });
    expect(minutes(work.time)).toMatchObject({ human: 30, shared: 10 });
    expect(work.project).toEqual({ projectId: polis, name: 'polis' });
  });
});

describe('сводка', () => {
  it('темы со стадией и затором, люди, что идёт, ждёт и дописано; пустой промежуток — день движения', async () => {
    const one = await world('one');
    const { stand, polis } = one;
    for (const name of ['Замысел', 'Вход']) {
      const words = { name, result: 'Готово', check: 'Посмотреть' };
      await stand.act('projects.addStage', { projectId: polis, ...words });
    }
    stand.now = at(-10);
    await stand.act('projects.startStage', { projectId: polis, stage: 2 });
    stand.now = NOW;

    const early = text([human(-60, 'раз'), agent(-59, 'polis')]);
    await stand.settle('early', early);
    model.answer = () => ({
      topic: 'вход',
      phrase: 'Войти можно',
      blocker: 'Ждём адрес',
    });
    const late = text([human(0, 'два'), agent(1, 'polis'), human(2, 'три')]);
    await stand.settle('late', late, OLEG);
    // Прежнюю тему модель видит, чтобы звать то же дело так же.
    expect(model.asked[0]).not.toContain('Прежние темы проекта:');
    expect(model.asked[1]).toContain('Прежние темы проекта:\\n- Вход');

    model.answer = () => undefined;
    const stuck = text([
      human(100, 'четыре'),
      agent(101, 'polis'),
      human(102, 'пять'),
    ]);
    await stand.settle('stuck', stuck);
    await stand.send('fresh', text([human(500, 'идёт')]));
    const { now } = stand;

    const [first, second] = [
      await stand.read('labor.listWork', { projectId: polis }),
    ].flat() as { workId: string; stage?: object }[];
    expect([first?.stage, second?.stage]).toEqual([
      { stage: 2, name: 'Вход' },
      undefined,
    ]);
    const res = await summary(one, polis, { from: at(-60), to: at(60) });
    expect(res).toEqual({
      running: true,
      movedAt: now,
      topics: [
        {
          topic: 'вход',
          blocker: 'Ждём адрес',
          works: [
            {
              workId: first?.workId,
              endedAt: at(2),
              phrase: 'Войти можно',
              stage: { stage: 2, name: 'Вход' },
            },
            { workId: second?.workId, endedAt: at(-59), phrase: 'Работает' },
          ],
        },
      ],
      time: {
        human: 17 * MINUTE,
        replies: 2,
        remote: 0,
        shared: 0,
        agents: MINUTE,
      },
      people: [
        { personId: OLEG, name: 'Олег' },
        { personId: ANN, name: 'Анна' },
      ],
      waiting: { sessions: 1, since: at(100) },
      late: 2,
    });

    const none = await summary(one, polis, { from: at(200), to: at(300) });
    expect([none.topics, none.people, none.late]).toEqual([[], [], 0]);
    expect(none.movedAt).toBe(now);
  });

  it('nested — вместе с работой вложенной, одним счётом; без него — только своя', async () => {
    const one = await world('nested');
    const { stand, polis } = one;
    const inside = { goalId: polis, name: 'Вход', result: 'Открывается' };
    const { projectId: goal } = await stand.act('projects.addGoal', inside);
    stand.dirs = [
      { dir: '/w/polis', project: 'u7/polis' },
      { dir: '/w/school', project: 'u7/polis/Вход' },
    ];
    await stand.settle('a', text(pair(0, 'polis')));
    await stand.settle('b', text(pair(10, 'school')));

    const works = ({ topics }: { topics: { works: object[] }[] }) =>
      topics.flatMap((topic) => topic.works);
    const own = await summary(one, polis);
    expect(works(own)).toEqual([
      { workId: expect.any(String), endedAt: at(31), phrase: 'Работает' },
    ]);
    const whole = await summary(one, polis, { nested: true });
    expect(works(whole)).toMatchObject([
      { projectId: goal, endedAt: at(41) },
      { projectId: polis, endedAt: at(31) },
    ]);
    expect([own.movedAt, whole.movedAt]).toEqual([at(31), at(41)]);
    // Одновременное внутри одного дерева — не «в двух делах сразу».
    expect([own.time.shared, whole.time.shared]).toEqual([10 * MINUTE, 0]);
  });

  it('nested — на любой глубине, и закрытая, и у цели, что стала проектом', async () => {
    const one = await world('deep');
    const { stand, polis, school } = one;
    const add = async (goalId: string, name: string) => {
      const inside = { goalId, name, result: 'Готово' };
      return (await stand.act('projects.addGoal', inside)).projectId;
    };
    const outer = await add(polis, 'Вход');
    const deeper = await add(outer, 'Почта');
    stand.dirs = [{ dir: '/w/polis', project: 'u7/polis/Вход/Почта' }];
    await stand.settle('a', text(pair(0, 'polis')));

    const reason = 'передумали';
    for (const projectId of [deeper, outer]) {
      await stand.act('projects.cancelProject', { projectId, reason });
    }
    const { polis: company } = await stand.read('projects.getProject', {
      projectId: school,
    });
    const ownPolisId = crypto.randomUUID();
    await stand.act('polis.foundPolis', {
      ...{ polisId: ownPolisId, parentId: company.polisId, kind: 'project' },
      ...{ name: 'Команда', leaderId: ANN, basis: 'так решили' },
    });
    const given = { projectId: polis, ownPolisId, reason: 'своя команда' };
    await stand.act('projects.giveOwnPolis', given);

    const res = await summary(one, polis, { nested: true });
    expect(res.topics[0].works).toMatchObject([{ projectId: deeper }]);
    expect(res.time.human).toBe(30 * MINUTE);
    expect((await summary(one, polis)).topics).toEqual([]);
  });
});

describe('скрыть запись', () => {
  it('слов нет ни в ответах, ни в базах, ни в журнале; время и след видны; чужую не скрыть', async () => {
    const one = await world('one');
    const { stand, polis } = one;
    const WORDS = ['тайна-реплики-4c1', 'тайна-ответа-9d2', 'тайна-темы-7e3'];
    const [reply = '', answer = '', topic = ''] = WORDS;
    model.answer = (body) =>
      body.includes(reply)
        ? { topic, phrase: topic, blocker: topic, details: topic }
        : { topic: 'Меню', phrase: 'Меню короче' };
    await stand.settle(
      'secret',
      text([human(0, reply), agent(3, 'polis', answer), human(5, 'ещё')]),
    );
    await stand.settle('open', text([human(60, 'меню'), agent(61, 'polis')]));
    const states = stand.states();
    for (const word of WORDS) expect(states).toContain(word);

    const works = await stand.read('labor.listWork', { projectId: polis });
    const { workId } = works.at(-1);
    const { time } = await summary(one, polis);
    const alien = await stand.call('labor.hideWork', { workId }, OLEG);
    expect(alien.error).toMatchObject({
      code: 'ACCESS_DENIED',
      payload: { denyMessage: 'Скрыть может только автор.' },
    });
    expect(stand.states()).toBe(states);

    await stand.act('labor.hideWork', { workId });
    const after = await summary(one, polis);
    const work = await stand.read('labor.getWork', { workId });
    expect(work).toMatchObject({
      hiddenAt: stand.now,
      person: { personId: ANN, name: 'Анна' },
    });
    expect(work.text).toBeUndefined();
    expect(after.time).toEqual(time);
    expect(after.hidden).toMatchObject({
      works: 1,
      time: { human: 20 * MINUTE },
    });
    const answers = [
      after,
      work,
      await stand.read('labor.listWork', { projectId: polis }),
    ];
    expect(JSON.stringify(answers)).toContain('Меню короче');
    expect(stand.states()).toContain('Меню короче');
    expect(stand.leftovers()).toContain('"op":"eraseWords"');
    for (const place of [
      JSON.stringify(answers),
      stand.states(),
      stand.leftovers(),
    ]) {
      for (const word of WORDS) expect(place).not.toContain(word);
    }
  });
});
