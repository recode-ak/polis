import { describe, expect, it } from 'bun:test';
import type { OutputOf } from 'dmg-core';
import { expectErr, expectOk, TEST_NOW, testUuid } from 'dmg-core/testing';
import type {
  CountActivitiesUcDef,
  GetActivityUcDef,
  ListActivitiesUcDef,
} from './activities';
import {
  ACTIVITY,
  ANNA,
  GOAL,
  M,
  MARK,
  MENTOR,
  OLEG,
  PEER,
  POLIS,
  review,
  SCHOOL,
  schoolInMemory,
  useSchool,
  VERA,
  ZOYA,
} from './activities.fixture';
import { consumer } from './consumer.fixture';

// Путь приложения: мероприятие ведёт polis, задачи людей открывает и закрывает
// само приложение.

const { live, inMemory, sources } = useSchool('open-polis-activities-');
type Activity = OutputOf<typeof GetActivityUcDef>;
type Listed = OutputOf<typeof ListActivitiesUcDef>;
type Counted = OutputOf<typeof CountActivitiesUcDef>;
type Opened = Pick<Awaited<ReturnType<typeof live>>, 'school'>;

const at = (minutes: number) => TEST_NOW + minutes * 60_000;
const [FIX, FINE] = [
  { code: 'fix', label: 'Есть замечания' },
  { code: 'fine', label: 'Одобрено' },
];
const read = async ({ school }: Opened, activityId = ACTIVITY) =>
  expectOk(await school.ask(M, 'getActivity', { activityId })) as Activity;

const list = async ({ school }: Opened, input: object) =>
  expectOk(await school.ask(M, 'listActivities', input)) as Listed;

describe.each(sources)('%s: open-polis/activities', (_name, open) => {
  it('SC-1: завели — позвали — взяли, отказались, сделали — просят снова — поправили — закончили', async () => {
    const stand = await open();
    const { school, alone, polisId, setNow } = stand;
    /** Кто-то нажал в приложении — зовёт его операция; `null` — само. */
    const act = async (by: string | null, uc: string, input: object) => {
      const said = { activityId: ACTIVITY, ...input };
      const res = by
        ? await school.pass(M, uc, said, by)
        : await school.alone(M, uc, said);
      return expectOk(res) as never;
    };
    const key = (personId: string) => `${ACTIVITY}:${personId}`;
    const task = (personId: string) =>
      alone('projects.openAppTask', {
        ...{ kind: 'review', key: key(personId), refs: {}, polisId },
        ...{ text: 'Посмотреть код', goalId: GOAL, personIds: [personId] },
      });
    const settle = (personId: string, outcome: string) =>
      alone('projects.closeAppTask', {
        ...{ kind: 'review', key: key(personId), outcome },
      });
    const tasks = async (personId: string) =>
      expectOk(
        await school.ask('projects', 'listPersonTasks', { personId }),
      ) as object[];

    setNow(at(0));
    expect(await act(ANNA, 'openActivity', review)).toEqual({
      ...{ opened: true, openedAt: at(0) },
    } as never);

    // Олег дошёл до шага позже: приложение его дозвало; Вера уже в списке.
    setNow(at(1));
    const more = [VERA, OLEG].map((personId) => ({ personId, as: PEER }));
    expect(await act(null, 'inviteToActivity', { people: more })).toEqual({
      invited: [OLEG],
    } as never);

    // Вера взяла: сначала отметка, потом задача.
    setNow(at(2));
    const vera = { personId: VERA };
    expect(
      await act(VERA, 'markActivity', { ...vera, state: 'taken' }),
    ).toEqual({ changed: true, state: 'taken', since: at(2) } as never);
    await task(VERA);
    expect(await tasks(VERA)).toHaveLength(1);

    // Олег не сможет, а Зою не звали: она просто посмотрела на GitHub.
    setNow(at(3));
    await act(OLEG, 'markActivity', { personId: OLEG, state: 'declined' });
    const zoya = { personId: ZOYA, state: 'done', answer: FINE };
    const alien = await school.alone(M, 'markActivity', {
      ...{ activityId: ACTIVITY, ...zoya },
    });
    expect(expectErr(alien as never, 'ACTIVITY_ROLE_NEEDED')).toMatchObject({
      payload: { personId: ZOYA },
    } as never);
    await act(null, 'markActivity', { ...zoya, as: PEER, at: at(2) });

    // Вера нажала «Сделал»; ответ приложение дочитало потом, ревью было раньше.
    setNow(at(10));
    await act(VERA, 'markActivity', { ...vera, state: 'done' });
    await settle(VERA, 'done');
    expect(await tasks(VERA)).toEqual([]);
    setNow(at(15));
    const seen = { ...vera, state: 'done', answer: FIX, at: at(9) };
    expect(await act(null, 'markActivity', seen)).toEqual({
      ...{ changed: true, state: 'done', since: at(9), answer: FIX },
    } as never);
    // Следующий опрос находит то же ревью.
    expect(await act(null, 'markActivity', seen)).toMatchObject({
      changed: false,
    } as never);

    // Анна поправила и просит посмотреть снова; старое ревью больше не в счёт.
    setNow(at(20));
    await act(ANNA, 'markActivity', { ...vera, state: 'again' });
    await task(VERA);
    expect(await act(null, 'markActivity', seen)).toMatchObject({
      ...{ changed: false, state: 'again' },
    } as never);
    setNow(at(30));
    await act(null, 'markActivity', { ...seen, answer: FINE, at: at(28) });
    await settle(VERA, 'done');

    // Анна уточнила просьбу; Марк видит её среди тех, куда его зовут.
    setNow(at(35));
    const edited = { title: 'Посмотри форму и оплату', dueAt: at(60) };
    expect(await act(ANNA, 'editActivity', edited)).toEqual({
      changed: true,
    } as never);
    const waiting = { personIds: [MARK], states: ['invited'], open: true };
    expect(await list(stand, waiting)).toEqual({
      ...{ items: [await read(stand)], total: 1 },
    });

    setNow(at(40));
    expect(await act(ANNA, 'closeActivity', { outcome: 'done' })).toEqual({
      closed: true,
    } as never);
    const late = { activityId: ACTIVITY, personId: MARK, state: 'taken' };
    expect(
      expectErr(
        (await school.pass(M, 'markActivity', late, MARK)) as never,
        'ACTIVITY_CLOSED',
      ),
    ).toMatchObject({ payload: { outcome: 'done', at: at(40) } } as never);

    const { people: _, ...said } = review;
    const invited = (minutes: number, by?: string) => ({
      ...{ invitedAt: at(minutes), ...(by && { invitedBy: by }) },
    });
    const got = await read(stand);
    expect(got).toEqual({
      ...{ ...said, ...edited, app: SCHOOL, polisId },
      ...{ openedAt: at(0), openedBy: ANNA },
      previous: [{ title: review.title, until: at(35), by: ANNA }],
      people: [
        {
          ...{ personId: VERA, as: PEER, ...invited(0, ANNA) },
          ...{ state: 'done', since: at(28), answer: FINE },
          marks: [
            { state: 'taken', at: at(2), by: VERA },
            { state: 'done', at: at(9), by: VERA, answer: FIX },
            { state: 'again', at: at(20), by: ANNA },
            { state: 'done', at: at(28), answer: FINE },
          ],
        },
        {
          ...{ personId: MARK, as: MENTOR, ...invited(0, ANNA) },
          ...{ state: 'invited', since: at(0), marks: [] },
        },
        {
          ...{ personId: OLEG, as: PEER, ...invited(1) },
          ...{ state: 'declined', since: at(3) },
          marks: [{ state: 'declined', at: at(3), by: OLEG }],
        },
        {
          ...{ personId: ZOYA, as: PEER },
          ...{ state: 'done', since: at(2), answer: FINE },
          marks: [{ state: 'done', at: at(2), answer: FINE }],
        },
      ],
      closed: { outcome: 'done', at: at(40), by: ANNA },
    } as never);

    expect(await list(stand, waiting)).toEqual({ items: [], total: 0 });
    const ended = { closedAfter: at(39), app: SCHOOL };
    expect(await list(stand, ended)).toEqual({ items: [got], total: 1 });

    // Повтор первой просьбы второго не заводит и говорит, что уже кончилось.
    expect(await act(ANNA, 'openActivity', review)).toEqual({
      ...{ opened: false, openedAt: at(0), closed: got.closed },
    } as never);
  });

  it('SC-2: две пары — один отметил обоих — второй сказал «меня не было» — срок вышел, «не состоялось»', async () => {
    const stand = await open();
    const { school, setNow } = stand;
    const [met, missed] = [testUuid('met'), testUuid('missed')];
    /** Кто-то нажал в приложении; `null` — само. */
    const act = async (by: string | null, uc: string, input: object) => {
      const res = by
        ? await school.pass(M, uc, input, by)
        : await school.alone(M, uc, input);
      return expectOk(res) as never;
    };
    const [helper, novice] = [
      { code: 'helper', label: 'помогает' },
      { code: 'novice', label: 'учится' },
    ];
    const about = { kind: 'project', id: GOAL };
    const people = [
      { personId: MARK, as: helper },
      { personId: VERA, as: novice },
    ];
    setNow(at(0));
    for (const activityId of [met, missed]) {
      const pair = { activityId, about, kind: 'pair', title: 'Пара', people };
      await act(null, 'openActivity', { ...pair, dueAt: at(60) });
    }

    // Марк отметил встречу: «сделал» у обоих.
    setNow(at(10));
    const done = { activityId: met, state: 'done' };
    for (const personId of [MARK, VERA]) {
      await act(MARK, 'markActivity', { ...done, personId });
    }
    const personIds = [MARK, VERA];
    const count = async () => {
      const input = { personIds, kinds: ['pair'], openedAfter: at(-1) };
      const res = await school.ask(M, 'countActivities', input);
      const { items } = expectOk(res) as Counted;
      return items.map(({ personId, as, invited, taken, done, uninvited }) => [
        ...[personId, as.code, invited, taken, done, uninvited],
      ]);
    };
    const mark = [MARK, 'helper', 2, 1, 1, 0];
    // Порядок — по id человека.
    const inOrder = (...lines: (string | number)[][]) =>
      lines.sort(([a = ''], [b = '']) => (a < b ? -1 : 1));
    expect(await count()).toEqual(inOrder(mark, [VERA, 'novice', 2, 1, 1, 0]));

    // Вера говорит сама, из приложения; Марк себя отметил сам, и ему отказ.
    setNow(at(20));
    const one = { activityId: met };
    expect(await act(VERA, 'sayAbsent', one)).toEqual({
      changed: true,
    } as never);
    const again = await school.ask(M, 'sayAbsent', one, VERA);
    expect(expectOk(again)).toEqual({ changed: false } as never);
    expectErr(
      (await school.pass(M, 'sayAbsent', one, MARK)) as never,
      'ACTIVITY_NOT_MARKED',
    );
    expectErr(
      (await school.alone(M, 'sayAbsent', one)) as never,
      'ACCESS_DENIED',
    );
    // Марк отмечает её ещё раз: её слово остаётся.
    expect(
      await act(MARK, 'markActivity', { ...done, personId: VERA }),
    ).toEqual({ changed: false, state: 'absent', since: at(20) } as never);
    expect(await count()).toEqual(inOrder(mark, [VERA, 'novice', 1, 0, 0, 0]));
    const absent = { personIds: [VERA], states: ['absent'] };
    expect((await list(stand, absent)).items).toEqual([await read(stand, met)]);

    // Срок вышел: приложение закрывает обе.
    setNow(at(61));
    for (const activityId of [met, missed]) {
      const ended = { activityId, outcome: 'failed' };
      expect(await act(null, 'closeActivity', ended)).toEqual({
        closed: true,
      } as never);
    }
    const got = await read(stand, met);
    expect(got.closed).toEqual({ outcome: 'failed', at: at(61) });
    expect(got.people).toMatchObject([
      { personId: MARK, state: 'done', marks: [{ by: MARK }] },
      {
        ...{ personId: VERA, state: 'absent', since: at(20) },
        marks: [
          { state: 'done', at: at(10), by: MARK },
          { state: 'absent', at: at(20), by: VERA },
        ],
      },
    ]);
  });
});

describe('open-polis/activities на живом сервисе', () => {
  it('полис берётся у дела: цель, проект со своим полисом, задача приложения; закрытое — тоже; закрыть его мероприятие не мешает', async () => {
    const stand = await live();
    const { school, alone, command, polisId } = stand;
    const lead = async (path: string, input: object) => {
      const [module = '', uc = ''] = path.split('.');
      return expectOk(await school.ask(module, uc, input, ANNA));
    };
    const [own, project] = [testUuid('own'), testUuid('project')];
    const place = { parentId: polisId, polisId: own, kind: 'project' };
    const led = { leaderId: ANNA, name: 'Поток', basis: 'Пример' };
    await lead('polis.foundPolis', { ...place, ...led });
    // Хозяин от внешнего полиса не переходит: его назначает команда.
    const owner = { polisId: own, ownerApp: SCHOOL, basis: 'Пример' };
    await command('setOwnerApp', owner);
    const plan = { polisId, name: 'Сайт', result: 'Есть', ownPolisId: own };
    await lead('projects.createProject', { ...plan, projectId: project });
    const step = { kind: 'step', key: 's1' };
    const { taskId } = (await alone('projects.openAppTask', {
      ...{ ...step, refs: {}, text: 'Шаг', personIds: [VERA], polisId },
    })) as { taskId: string };

    const openAt = async (name: string, kind: string, id: string) => {
      const activityId = testUuid(name);
      const input = { ...review, activityId, about: { kind, id } };
      await alone(`${M}.openActivity`, input);
      return (await read(stand, activityId)).polisId;
    };
    expect(await openAt('a', 'project', GOAL)).toBe(polisId);
    expect(await openAt('b', 'project', project)).toBe(own);
    expect(await openAt('c', 'task', taskId)).toBe(polisId);

    await alone('projects.closeAppTask', { ...step, outcome: 'done' });
    const done = { projectId: GOAL, words: 'Работает' };
    await alone('projects.completeProject', done);
    expect(await openAt('d', 'project', GOAL)).toBe(polisId);
    expect(await openAt('e', 'task', taskId)).toBe(polisId);

    // Свой полис закрывается вместе с проектом: новое завести негде.
    const words = { projectId: project, words: 'Есть' };
    await lead('projects.completeProject', words);
    // Дела закрылись при открытых мероприятиях, и те остались открыты.
    expect((await list(stand, { open: true })).total).toBe(5);
    const about = { kind: 'project', id: project };
    const input = { ...review, activityId: testUuid('f'), about };
    const res = await school.alone(M, 'openActivity', input);
    expectErr(res as never, 'POLIS_CLOSED');
    // А начатое читается, меняется и заканчивается.
    const started = { activityId: testUuid('b') };
    const mark = { ...started, personId: VERA, state: 'taken' };
    await alone(`${M}.markActivity`, mark);
    await alone(`${M}.closeActivity`, { ...started, outcome: 'failed' });
    expect(await read(stand, testUuid('b'))).toMatchObject({
      closed: { outcome: 'failed' },
    });
  });

  it('другое приложение и человек напрямую ничего не меняют, а читает и гость', async () => {
    const stand = await live();
    const { school, named, alone } = stand;
    const shop = named('shop');
    const refused = await shop.alone(M, 'openActivity', review);
    expectErr(refused as never, 'ACCESS_DENIED');
    await alone(`${M}.openActivity`, review);
    const before = await read(stand);
    const mark = { activityId: ACTIVITY, personId: VERA, state: 'taken' };
    expectErr(
      (await shop.pass(M, 'markActivity', mark, VERA)) as never,
      'ACCESS_DENIED',
    );
    expectErr(
      (await school.ask(M, 'markActivity', mark, VERA)) as never,
      'UNAUTHORIZED',
    );
    const seen = await shop.ask(M, 'getActivity', { activityId: ACTIVITY });
    expect(expectOk(seen)).toEqual(before as never);
  });
});

describe('open-polis/activities в памяти', () => {
  it('другое приложение и человек напрямую ничего не меняют', async () => {
    const { school } = await inMemory();
    // У каждого источника своя память: цель в этой — примером.
    const about = { name: 'Магазин', result: 'Работает', manager: ANNA };
    const goal = { projectId: GOAL, polisId: POLIS, ...about };
    const shop = consumer(schoolInMemory('shop', [goal]));
    const refused = await shop.alone(M, 'openActivity', review);
    expectErr(refused as never, 'ACCESS_DENIED');
    const res = await school.ask(M, 'openActivity', review, ANNA);
    expectErr(res as never, 'UNAUTHORIZED');
  });

  it('сервис «недоступен» — отказ; поднялся — записанное на месте', async () => {
    const stand = await inMemory();
    const { school, alone, source } = stand;
    await alone(`${M}.openActivity`, review);
    const before = await list(stand, {});
    expect(before.total).toBe(1);
    source.down = true;
    for (const [uc, input] of [
      ['listActivities', {}],
      ['editActivity', { activityId: ACTIVITY, title: 'Иначе' }],
      ['countActivities', { personIds: [VERA] }],
    ] as const) {
      const res = await school.alone(M, uc, input);
      expectErr(res as never, 'SERVICE_UNAVAILABLE');
    }
    source.down = false;
    expect(await list(stand, {})).toEqual(before);
  });
});
