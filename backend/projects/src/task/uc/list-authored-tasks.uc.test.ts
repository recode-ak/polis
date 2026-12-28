import { beforeEach, describe, expect, it } from 'bun:test';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  ListPolisesUcDef,
} from '@polis/domain/polis/contract';
import { CoreErrors, GuestCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import {
  ALIEN,
  GULNARA,
  LEADER,
  OLEG,
  POLIS,
  PROJECT,
  T0,
  T1,
  VERA,
} from '../../project/uc/project-uc.fixture';
import { AppTaskUcStand, NOWHERE } from './app-task-uc.fixture';
import { ListAuthoredTasksUc } from './list-authored-tasks.uc';
import { ListTasksUc } from './list-tasks.uc';
import { OTHER_POLIS, TASK } from './task-uc.fixture';

const [OLDER, THIRD] = [testUuid('older-task'), testUuid('third-task')];
const guest = new GuestCaller();

let stand: AppTaskUcStand;
let uc: ListAuthoredTasksUc;
beforeEach(() => {
  stand = new AppTaskUcStand();
  uc = new ListAuthoredTasksUc(stand.deps, stand.module);
});

const ask = (personId = VERA) => uc.handle({ personId }, guest, TEST_TRACE);
const list = async (personId = VERA) => expectOk(await ask(personId));
const ids = async (personId = VERA) =>
  (await list(personId)).map(({ taskId }) => taskId);
/** Что спросили о полисах, по порядку: обо всех или о названном. */
const asked = () =>
  stand.polis.received.map(({ def, input }) => [
    ...[def.name, (input as { polisId?: string }).polisId],
  ]);
const NAMES = [ListPolisesUcDef.name, undefined];

const vera = { personId: VERA, name: 'Вера' };
const oleg = { personId: OLEG, name: 'Олег' };

describe('ListAuthoredTasksUc', () => {
  it('слова закрывшего — и автору в «Я поручил», с прежними; стёртые — только когда', async () => {
    const task = stand.seedTask(
      {},
      (row) => row.complete(OLEG, T0, undefined, 'Начал'),
      (row) => row.sayWords('Закончил', T1),
    );
    const words = {
      ...{ text: 'Закончил', at: T1 },
      previous: [{ text: 'Начал', at: T0 }],
    };
    expect(await list()).toMatchObject([{ closed: { by: oleg, words } }]);

    expectOk(task.eraseWords(T1));
    stand.tasks.seed(task.snapshot());
    const [erased] = await list();
    expect(erased?.closed).toEqual({ at: T0, by: oleg, wordsErasedAt: T1 });
  });

  it('поручения человека по всем полисам, и закрытые, давние первыми', async () => {
    stand.seedTask({ at: T1 }, (task) => task.decline('Уезжаю', OLEG, T1 + 5));
    const goal = { projectId: PROJECT, name: 'Прежнее' };
    stand.seed();
    stand.seedTask({ uuid: THIRD, at: T0 + 1, goal, due: '2027-01-15' });
    stand.seedTask({ uuid: OLDER, polisId: OTHER_POLIS, text: 'Старая' });

    const by = (at: number) => ({
      ...{ person: oleg, left: false, how: 'assigned', at },
    });
    const polis = { polisId: POLIS, name: 'u7-dev' };
    const text = 'Позвонить в типографию';
    expect(await list()).toEqual([
      {
        ...{ taskId: OLDER, text: 'Старая', author: vera, since: T0 },
        polis: { polisId: OTHER_POLIS, name: 'gis-expert' },
        ...{ state: 'active', vacant: false, assignee: by(T0) },
      },
      {
        ...{ taskId: THIRD, text, author: vera, since: T0 + 1, polis },
        ...{ goal: { ...goal, name: 'open-polis' }, due: '2027-01-15' },
        ...{ state: 'active', vacant: false, assignee: by(T0 + 1) },
      },
      {
        ...{ taskId: TASK, text, author: vera, since: T1, polis },
        ...{ state: 'declined', vacant: false, assignee: by(T1) },
        closed: {
          ...{ at: T1 + 5, by: oleg },
          reason: { text: 'Уезжаю', at: T1 + 5 },
        },
      },
    ]);
    // О каждом полисе — раз, сколько бы задач в нём ни стояло.
    expect(asked()).toEqual([
      NAMES,
      [GetPolisUcDef.name, OTHER_POLIS],
      [GetParticipantsUcDef.name, OTHER_POLIS],
      [GetPolisUcDef.name, POLIS],
      [GetParticipantsUcDef.name, POLIS],
    ]);
  });

  it('полис без открытых задач — людей в нём не спрашивают; left у закрытой нет', async () => {
    stand.seedTask({ polisId: OTHER_POLIS });
    // Открытых там две, а спросят раз.
    stand.seedTask({ uuid: THIRD, polisId: OTHER_POLIS, at: T0 + 1 });
    // Гульнары в u7-dev уже нет, но задача закрыта.
    stand.participants({});
    const closed = { uuid: OLDER, at: T1, assigneeId: GULNARA };
    stand.seedTask(closed, (task) => task.complete(GULNARA, T1));
    expect(await list()).toMatchObject([
      { taskId: TASK, state: 'active' },
      { taskId: THIRD, state: 'active' },
      {
        ...{ taskId: OLDER, polis: { name: 'u7-dev' }, state: 'done' },
        ...{ assignee: { left: false }, vacant: false },
      },
    ]);
    expect(asked()).toEqual([
      NAMES,
      [GetPolisUcDef.name, OTHER_POLIS],
      [GetParticipantsUcDef.name, OTHER_POLIS],
    ]);
  });

  it('список: кто отказался, кто ушёл, есть ли кому взять — в своём полисе', async () => {
    const personIds = [OLEG, GULNARA];
    stand.seedTask({ personIds }, (task) => task.decline('Нет', OLEG, T1));
    // Гульнара — участница u7-dev, а в gis-expert её нет.
    const there = { uuid: OLDER, polisId: OTHER_POLIS, at: T1 };
    stand.seedTask({ ...there, personIds: [GULNARA] });

    const gulnara = { person: { personId: GULNARA } };
    expect(await list()).toMatchObject([
      {
        ...{ taskId: TASK, state: 'waiting', vacant: false },
        people: [
          { person: oleg, left: false, declinedAt: T1 },
          { ...gulnara, left: false },
        ],
      },
      {
        ...{ taskId: OLDER, vacant: true },
        people: [{ ...gulnara, left: true }],
      },
    ]);
  });

  it('элемент — такой же, как в listTasks', async () => {
    stand.seedTask({ personIds: [OLEG, ALIEN] });
    const inPolis = new ListTasksUc(stand.deps, stand.module);
    const found = await inPolis.handle({ polisId: POLIS }, guest, TEST_TRACE);
    expect(await list()).toEqual(expectOk(found));
  });

  it('порученные ему, задачи приложений и чужие — не здесь; незнакомый — пусто', async () => {
    stand.seedTask({ authorId: LEADER, assigneeId: VERA });
    stand.seedApp({ uuid: OLDER });
    for (const personId of [VERA, OLEG, ALIEN]) {
      expect(await list(personId)).toEqual([]);
    }
    expect(new Set(asked().flat())).toEqual(new Set(NAMES));
    expect(await ids(LEADER)).toEqual([TASK]);
  });

  it('полис закрыт — задача здесь; полиса нет — нет одной её строки', async () => {
    stand.shut.add(POLIS);
    stand.seedTask();
    stand.seedTask({ uuid: OLDER, polisId: NOWHERE });
    expect(await ids()).toEqual([TASK]);
  });

  it.each([[ListPolisesUcDef], [GetPolisUcDef], [GetParticipantsUcDef]])(
    'сосед не ответил на $name — отказ всему чтению',
    async (def) => {
      stand.seedTask();
      stand.polis.answer(def, () =>
        CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'polis' }),
      );
      expectErr(await ask(), 'SERVICE_UNAVAILABLE');
    },
  );

  it('сервис людей молчит — ответ без имён', async () => {
    stand.seedTask();
    stand.silence();
    const [task] = await list();
    expect(task?.author).toEqual({ personId: VERA });
    expect(task?.assignee?.person).toEqual({ personId: OLEG });
  });
});
