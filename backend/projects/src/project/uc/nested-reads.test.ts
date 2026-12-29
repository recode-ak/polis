import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { TaskAr } from '@polis/domain/projects';
import { GuestCaller, type Identified } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { createProjectsModule } from '../../projects.module';
import {
  fromApp,
  GOALS,
  GULNARA,
  LEADER,
  MARAT,
  OLEG,
  OUTER,
  POLIS,
  PROJECT,
  ProjectUcStand,
  T0,
  T1,
  TEAM,
  VERA,
} from './project-uc.fixture';

// Чтения вложенных: Вера ведёт внешнюю «Портал», Олег — то, что в ней. Всё
// спрашивает гость: ход целей открыт всем.

const reason = 'так';
/** Внук: стоит в той, что в работе. */
const DEEP = testUuid('goal-deep');
const vera = { personId: VERA, name: 'Вера' };
const oleg = { personId: OLEG, name: 'Олег' };

let stand: ProjectUcStand;
beforeEach(() => {
  stand = new ProjectUcStand();
});

const read = (uc: string, input: object) =>
  createProjectsModule(stand.deps).dispatch(
    { uc, input } as never,
    new GuestCaller<Identified>(),
    fromApp(),
  );
type Row = {
  readonly projectId: string;
  readonly name: string;
  readonly step: string;
  readonly acceptors: readonly { readonly personId: string }[];
  readonly submission?: {
    readonly ready: { readonly [field: string]: unknown };
    readonly [field: string]: unknown;
  };
  readonly [field: string]: unknown;
};
const rows = async (uc: string, input: object) =>
  expectOk(await read(uc, input)) as unknown as readonly Row[];
const inside = (goalId = OUTER) => rows('listNestedGoals', { goalId });
const awaiting = () => rows('listAwaitingGoals', { polisId: POLIS });
const names = (all: readonly Row[]) => all.map(({ name }) => name);
const rowOf = async (projectId: string) => {
  const all = await rows('listNestedGoals', { polisId: POLIS });
  const row = all.find((one) => one.projectId === projectId);
  if (!row) throw new Error(`нет строки ${projectId}`);
  return row;
};
const card = async (projectId: string) =>
  expectOk(await read('getProject', { projectId })) as unknown as {
    readonly [field: string]: unknown;
  };
const listed = async (input: object = {}) =>
  (await rows('listProjects', { polisId: POLIS, ...input })) as readonly Row[];

const seedDeep = (at = T0) =>
  stand.seedOther({
    ...{ uuid: DEEP, name: 'Цены', managerId: MARAT, at },
    inside: { goal: { projectId: GOALS.started, name: 'Каталог' }, order: 1 },
  });
const yes = { words: 'Да', basis: 'own' } as const;
const back = { words: 'Нет цен' };
const sent = { ready: 'Макет', where: 'figma' };

describe('listNestedGoals', () => {
  it('прямые вложенные по порядку, без внуков; и закрытые', async () => {
    stand.seedGoals();
    seedDeep();
    stand.givenGoal(GOALS.next, (g) => g.stop(reason, LEADER, T1));
    expect(names(await inside())).toEqual(['Меню', 'Каталог', 'Поиск']);
    expect(names(await inside(GOALS.started))).toEqual(['Цены']);
    expect(await inside(DEEP)).toEqual([]);
  });

  it('строка целиком: сданная после возврата', async () => {
    stand.seedGoals({ customer: 'Клиника' });
    seedDeep();
    stand.givenGoal(
      GOALS.submitted,
      (g) => g.returnGoal(back, { customer: 'Клиника' }, VERA, T0 + 1),
      (g) => g.changeDetails({ check: 'Глазами' }, OLEG, T0 + 2),
      (g) => g.changeDetails({ due: '2027-03-01' }, OLEG, T0 + 2),
      (g) => g.changeDetails({ due: '2027-04-01', reason }, OLEG, T0 + 3),
      (g) => g.submitGoal(sent, OLEG, T1),
    );
    expect((await inside())[2]).toEqual({
      ...{ projectId: GOALS.submitted, goalId: OUTER, name: 'Поиск' },
      ...{ result: 'Школа работает', check: 'Глазами', since: T0 },
      ...{ due: '2027-04-01', firstDue: '2027-03-01', dueMoves: 1 },
      ...{ manager: oleg, managerLeft: false, customer: 'Клиника' },
      ...{ state: 'open', step: 'submitted' },
      submission: {
        ...{ by: oleg, at: T1 },
        ready: { text: 'Макет', at: T1 },
        where: { text: 'figma', at: T1 },
      },
      returned: {
        ...{ times: 1, by: vera, at: T0 + 1 },
        words: { text: 'Нет цен', at: T0 + 1 },
      },
      within: [{ projectId: OUTER, name: 'Портал' }],
      acceptors: [vera],
    });
  });

  it('принята, сделана, остановлена: чем кончилась и на чём стояла', async () => {
    stand.seedGoals();
    const happened = { day: '2026-12-01', imported: true } as const;
    stand.givenGoal(GOALS.submitted, (g) => g.acceptGoal(yes, {}, VERA, T1));
    stand.givenGoal(GOALS.next, (g) =>
      g.complete({ app: 'open-school' }, T1, 'Сдан', happened),
    );
    stand.givenGoal(GOALS.started, (g) => g.stop(reason, LEADER, T1));
    const [done, stopped, accepted] = await inside();
    const words = { text: 'Да', at: T1 };
    expect(accepted).toMatchObject({
      ...{ state: 'completed', step: 'accepted' },
      acceptance: { by: vera, at: T1, words, basis: 'own' },
      closed: { by: vera, at: T1, words },
    });
    expect(done).toMatchObject({
      ...{ state: 'completed', step: 'done' },
      closed: { app: 'open-school', at: T1, happened },
    });
    expect(done?.acceptance).toBeUndefined();
    expect(stopped).toMatchObject({
      ...{ state: 'stopped', step: 'started' },
      closed: { reason: { text: reason } },
    });
  });

  it('В26: по полису — все, внуки и закрытые; одинаковые имена не мешают', async () => {
    stand.seed();
    const happened = { day: '2026-11-01', imported: true } as const;
    const students = ['Айша', 'Болат'].map((name, at) => {
      const uuid = testUuid(name);
      stand.seedOther({ uuid, name, at: T0 + at });
      const goal = { projectId: uuid, name };
      const project = testUuid(`${name}-1`);
      const place = { uuid: project, name: 'Проект 1', at: T0 + at };
      stand.seedOther({ ...place, inside: { goal, order: 1 } });
      return { uuid, project };
    });
    const [first] = students;
    stand.givenGoal(first?.project ?? '', (g) =>
      g.complete({ app: 'open-school' }, T1, 'Сдан', happened),
    );
    const deep = testUuid('deep-lesson');
    const goal = { projectId: first?.project ?? '', name: 'Проект 1' };
    stand.seedOther({ uuid: deep, name: 'Урок', inside: { goal, order: 1 } });

    const all = await rows('listNestedGoals', { polisId: POLIS });
    expect(all).toHaveLength(3);
    const top = { projectId: first?.uuid, name: 'Айша' };
    for (const { uuid, project } of students) {
      expect(all).toContainEqual(
        expect.objectContaining({ projectId: project, goalId: uuid }),
      );
    }
    expect(await rowOf(first?.project ?? '')).toMatchObject({
      ...{ name: 'Проект 1', state: 'completed', within: [top] },
      closed: { at: T1, happened },
    });
    expect((await rowOf(deep)).within).toEqual([top, goal]);
  });

  it('счёт своих детей — у того, внутри кого заводили', async () => {
    stand.seedGoals();
    seedDeep();
    const [menu, catalog] = await inside();
    expect(menu?.goals).toBeUndefined();
    expect(catalog?.goals).toEqual({
      ...{ accepted: 0, done: 0, submitted: 0, started: 0 },
      ...{ total: 1, stopped: 0 },
    });
  });

  it('нужно ровно одно: цель или полис; нет такого — свой отказ', async () => {
    stand.seedGoals();
    for (const input of [{}, { goalId: OUTER, polisId: POLIS }]) {
      expectErr(await read('listNestedGoals', input), 'INPUT_VALIDATION');
    }
    const goalId = testUuid('missing');
    const none = await read('listNestedGoals', { goalId });
    const { payload } = expectErr(none, 'PROJECT_NOT_FOUND');
    expect(payload).toEqual({ projectId: goalId });
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: TEAM }),
    );
    for (const uc of ['listNestedGoals', 'listAwaitingGoals']) {
      expectErr(await read(uc, { polisId: TEAM }), 'POLIS_NOT_FOUND');
    }
  });
});

describe('В3, В18: кто вправе принять', () => {
  const who = async (id: string) => {
    const { acceptors, acceptor } = await rowOf(id);
    return { ids: acceptors.map(({ personId }) => personId), acceptor };
  };
  const name = (goalId: string, acceptorId: string | null) =>
    stand.givenGoal(goalId, (g) =>
      g.assignAcceptor({ acceptorId, reason }, LEADER, T0),
    );

  it('никто не назван — руководитель внешней; сменили его — новый', async () => {
    stand.seedGoals();
    seedDeep();
    expect(await who(GOALS.next)).toEqual({ ids: [VERA], acceptor: undefined });
    expect((await who(DEEP)).ids).toEqual([OLEG]);
    stand.givenGoal(OUTER, (g) =>
      g.assignManager({ managerId: MARAT, reason }, LEADER, T0),
    );
    expect((await who(GOALS.next)).ids).toEqual([MARAT]);
    // Внука перемена не касается.
    expect((await who(DEEP)).ids).toEqual([OLEG]);
  });

  it('назван у внешней, затем у самой: кто и у какой цели; ушёл — пусто', async () => {
    stand.seedGoals();
    seedDeep();
    stand.participants({ [POLIS]: [GULNARA] });
    name(OUTER, GULNARA);
    const gulnara = { personId: GULNARA, name: 'Гульнара' };
    expect(await who(GOALS.next)).toEqual({
      ids: [GULNARA],
      acceptor: { ...gulnara, projectId: OUTER },
    });
    expect((await who(DEEP)).ids).toEqual([OLEG]);
    name(GOALS.next, MARAT);
    // Марата сервис людей не знает: имени нет, id остаётся.
    expect(await who(GOALS.next)).toEqual({
      ids: [MARAT],
      acceptor: { personId: MARAT, projectId: GOALS.next },
    });
    stand.participants({});
    expect(await who(GOALS.started)).toEqual({
      ids: [],
      acceptor: { ...gulnara, projectId: OUTER },
    });
  });

  it('руководитель внешней вышел из полиса — пусто; у самой — managerLeft', async () => {
    stand.seedGoals();
    stand.members(LEADER, OLEG, MARAT);
    expect((await who(GOALS.next)).ids).toEqual([]);
    expect((await rowOf(GOALS.next)).managerLeft).toBe(false);
    stand.members(LEADER, VERA, MARAT);
    expect((await who(GOALS.next)).ids).toEqual([VERA]);
    expect((await rowOf(GOALS.next)).managerLeft).toBe(true);
  });

  it('внешняя — проект со своим полисом: руководителя нет, решает любой организатор', async () => {
    stand.team();
    stand.seed({ ownPolisId: TEAM });
    const goal = { projectId: PROJECT, name: 'open-polis' };
    stand.seedOther({ uuid: DEEP, name: 'Цены', inside: { goal, order: 1 } });
    expect((await who(DEEP)).ids).toEqual([LEADER, MARAT]);
  });
});

describe('listAwaitingGoals', () => {
  it('В9: сданная и возвращённая на третьем уровне — с внешними; остальных нет', async () => {
    stand.seedGoals();
    seedDeep();
    expect(names(await awaiting())).toEqual(['Поиск']);
    const deep = [
      (g: ReturnType<typeof seedDeep>) => g.startGoal(MARAT, T0),
      (g: ReturnType<typeof seedDeep>) => g.submitGoal(sent, MARAT, T0),
    ];
    stand.givenGoal(DEEP, ...deep);
    const within = [
      { projectId: OUTER, name: 'Портал' },
      { projectId: GOALS.started, name: 'Каталог' },
    ];
    const find = async () =>
      (await awaiting()).find(({ projectId }) => projectId === DEEP);
    expect(await find()).toMatchObject({ step: 'submitted', within });
    stand.givenGoal(DEEP, (g) => g.returnGoal(back, {}, OLEG, T1));
    expect(await find()).toMatchObject({
      ...{ step: 'started', within },
      returned: { by: oleg, at: T1, words: { text: 'Нет цен' } },
    });
    // Та же строка, что в `listNestedGoals`.
    expect(await find()).toEqual(await rowOf(DEEP));
  });

  it('сдана снова — ждёт; принята, сделана, остановлена — нет, и в счёте тоже', async () => {
    stand.seedGoals();
    const step = async () => (await awaiting()).map((row) => row.step);
    stand.givenGoal(GOALS.submitted, (g) => g.returnGoal(back, {}, VERA, T0));
    expect(await step()).toEqual(['started']);
    stand.givenGoal(GOALS.submitted, (g) => g.submitGoal(sent, OLEG, T1));
    expect(await step()).toEqual(['submitted']);
    stand.givenGoal(GOALS.submitted, (g) => g.stop(reason, LEADER, T1));
    expect(await step()).toEqual([]);
    const [outer] = await listed();
    expect(outer?.goals).toMatchObject({ submitted: 0, total: 2, stopped: 1 });
  });
});

describe('прежние чтения', () => {
  const COUNT = {
    ...{ accepted: 0, done: 0, submitted: 1, started: 1 },
    ...{ total: 3, stopped: 0 },
  };

  it('счёт у внешней — в списке, в карточке и в «Текущих»; без вложенных его нет', async () => {
    stand.seedGoals();
    stand.participants({});
    stand.givenGoal(OUTER, (g) => g.move(true, LEADER, T0));
    stand.seedOther({ uuid: PROJECT, at: T1 });
    const [outer, plain] = await listed();
    expect(outer?.goals).toEqual(COUNT);
    expect(JSON.stringify(plain)).not.toContain('goals');
    expect(outer).toMatchObject({ progress: { total: 0 } });
    for (const field of ['nextDue', 'lastMoveAt', 'lastAcceptedAt']) {
      expect(outer?.[field]).toBeUndefined();
    }
    const seen = await card(OUTER);
    expect(seen.goals).toEqual(COUNT);
    expect(seen.nested).toBeUndefined();
    expect(JSON.stringify(await card(PROJECT))).not.toMatch(/goals|nested/);
    const now = expectOk(await read('getCurrent', { polisId: POLIS }));
    expect(now).toMatchObject({ goals: [{ goals: COUNT }] });
  });

  it('В15: getProject по id вложенной — nested, те же сведения, что в строке', async () => {
    stand.seedGoals({ customer: 'Клиника' });
    stand.givenGoal(
      GOALS.submitted,
      (g) => g.returnGoal(back, {}, VERA, T1),
      (g) => g.submitGoal(sent, OLEG, T1 + 1),
    );
    const { nested, ...seen } = await card(GOALS.submitted);
    expect(nested).toEqual(await rowOf(GOALS.submitted));
    expect(nested).toMatchObject({
      ...{ step: 'submitted', goalId: OUTER, customer: 'Клиника' },
      submission: { at: T1 + 1, by: oleg },
      returned: { at: T1, by: vera },
    });
    expect(seen).toMatchObject({ name: 'Поиск', state: 'open', stages: [] });
  });

  it('принимающий назван у внешней: у вложенной он в nested, а acceptor — пуст', async () => {
    stand.seedGoals({ acceptorId: GULNARA });
    stand.participants({ [POLIS]: [GULNARA] });
    const seen = await card(GOALS.next);
    expect(seen.acceptor).toBeUndefined();
    expect(seen.acceptorLeft).toBeUndefined();
    expect(seen.nested).toMatchObject({
      acceptors: [{ personId: GULNARA }],
      acceptor: { personId: GULNARA, projectId: OUTER },
    });
  });

  it('В14: исправленные слова сдачи, возврата и приёмки — и в чтениях', async () => {
    stand.seedGoals();
    const fix = (record: number, field: 'ready' | 'words', was: string) =>
      stand.givenGoal(GOALS.submitted, (g) =>
        g.correctWords({ record, field, was, text: 'Точнее' }, OLEG, T1),
      );
    stand.givenGoal(
      GOALS.submitted,
      (g) => g.returnGoal(back, {}, VERA, T0),
      (g) => g.submitGoal(sent, OLEG, T0),
    );
    fix(4, 'words', 'Нет цен');
    fix(5, 'ready', 'Макет');
    stand.givenGoal(GOALS.submitted, (g) => g.acceptGoal(yes, {}, VERA, T0));
    fix(8, 'words', 'Да');
    const now = { text: 'Точнее' };
    const seen = {
      submission: { by: oleg, ready: now },
      returned: { by: vera, words: now },
      acceptance: { by: vera, words: now },
      closed: { words: now },
    };
    const row = await rowOf(GOALS.submitted);
    expect(row).toMatchObject(seen);
    // Прежняя редакция остаётся рядом.
    expect(row.submission?.ready.previous).toEqual([{ text: 'Макет', at: T0 }]);
    expect((await card(GOALS.submitted)).nested).toMatchObject(seen);
  });

  it('назван человек — и верхние, где его задача глубже', async () => {
    stand.seedGoals();
    seedDeep();
    stand.seed();
    const seedTask = (goalId: string, assigneeId: string) => {
      const task = {
        ...{ uuid: testUuid(goalId), polisId: POLIS, text: 'Позвонить' },
        ...{ assigneeId, goal: { projectId: goalId, name: 'Ц' } },
      };
      stand.tasks.seed(expectOk(TaskAr.create(task, LEADER, T0)).snapshot());
    };
    seedTask(DEEP, MARAT);
    seedTask(PROJECT, OLEG);
    expect(names(await listed({ personId: MARAT }))).toEqual(['Портал']);
    expect(names(await listed({ personId: OLEG }))).toEqual(['open-polis']);
    expect(await listed({ personId: VERA })).toEqual([]);
  });
});
