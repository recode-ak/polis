import { describe, expect, it } from 'bun:test';
import { allowed } from 'dmg-core';
import { expectOk, testUuid } from 'dmg-core/testing';
import { Company, PolisPeople } from '../project/company';
import { TaskAr } from './task.ar';
import { TaskPolicy } from './task.policy';

const [LEADER, MARAT, ANNA, VERA, ALIEN] = [
  ...(['nurbolat', 'marat', 'anna', 'vera', 'stranger'] as const),
].map((name) => testUuid(name)) as [string, string, string, string, string];

/** Полис с названными членами; ведут его Нурболат и Марат. */
const company = (...members: string[]) =>
  new Company({
    members: [
      ...members.map((personId) => ({ personId, organizerSince: undefined })),
      { personId: LEADER, organizerSince: 0 },
      { personId: MARAT, organizerSince: 1 },
    ].map(({ personId, organizerSince }) => ({
      person: { personId },
      since: 0,
      voice: false,
      organizerSince,
    })),
  });

const here = { periods: [{ gone: { at: 1 } }, {}] };
const gone = { periods: [{ gone: { at: 1 } }] };

const CONTENT = {
  uuid: testUuid('task'),
  polisId: testUuid('polis'),
  text: 'Позвонить',
};

/** Задача Анны, её делает Вера. */
const task = expectOk(TaskAr.create({ ...CONTENT, assigneeId: VERA }, ANNA, 0));

const { canCancel, canComplete, canCreate, canDecline, canMove } =
  TaskPolicy.rules;
const { canAssign, canChange, canTake } = TaskPolicy.rules;

/** Кому из названных можно. */
const who = (check: (uuid: string) => object) =>
  [LEADER, MARAT, ANNA, VERA, ALIEN].filter((uuid) =>
    Bun.deepEquals(check(uuid), allowed),
  );

describe('TaskPolicy.canCreate', () => {
  it('любой член полиса; посторонний и участник — нет', () => {
    const ctx = { company: company(ANNA) };
    expect(who((uuid) => canCreate.evaluate({ uuid }, ctx))).toEqual([
      LEADER,
      MARAT,
      ANNA,
    ]);
    expect(canCreate.evaluate({ uuid: VERA }, ctx)).toMatchObject({
      allowed: false,
      rule: 'canCreate',
    });
  });
});

describe('TaskPolicy: исполнитель', () => {
  const person = { personId: VERA };
  it.each([
    ['член', company(ANNA, VERA), [], [VERA]],
    ['участник сейчас', company(ANNA), [{ person, ...here }], [VERA]],
    ['ушедший участник', company(ANNA), [{ person, ...gone }], []],
    ['вышедший', company(ANNA), [], []],
  ])(
    '%s: отказывается только он, выполняет ещё и любой организатор',
    (_, polis, participants, assignee) => {
      const people = new PolisPeople(polis, participants);
      const ctx = { task, company: polis, people };
      const decline = who((uuid) => canDecline.evaluate({ uuid }, ctx));
      const complete = who((uuid) => canComplete.evaluate({ uuid }, ctx));
      expect(decline).toEqual(assignee);
      expect(complete).toEqual([LEADER, MARAT, ...assignee]);
    },
  );
});

describe('TaskPolicy: список', () => {
  const OLEG = testUuid('oleg');
  const ALL = [LEADER, MARAT, ANNA, VERA, OLEG, ALIEN];
  const person = { personId: OLEG };
  const waiting = () =>
    expectOk(TaskAr.create({ ...CONTENT, personIds: [VERA, OLEG] }, ANNA, 0));
  /** Кому можно взять, отказаться и выполнить; Олег — участник полиса. */
  const rights = (row: TaskAr, polis = company(ANNA, VERA, ALIEN)) => {
    const people = new PolisPeople(polis, [{ person, ...here }]);
    const ctx = { task: row, company: polis, people };
    return [canTake, canDecline, canComplete].map((rule) =>
      ALL.filter((uuid) =>
        Bun.deepEquals(rule.evaluate({ uuid }, ctx), allowed),
      ),
    );
  };

  it('ждёт: берут и отказываются названные, выполняет только организатор', () => {
    const named = [VERA, OLEG];
    expect(rights(waiting())).toEqual([named, named, [LEADER, MARAT]]);
  });

  it('отказавшийся остаётся названным: ему ответят, что случилось', () => {
    const row = waiting();
    expectOk(row.decline('Некогда', VERA, 1));
    expect(rights(row).slice(0, 2)).toEqual([
      [VERA, OLEG],
      [VERA, OLEG],
    ]);
  });

  it('взял — выполняет и он, опоздавший — нет', () => {
    const row = waiting();
    expectOk(row.take(OLEG, 1));
    expect(rights(row)[2]).toEqual([LEADER, MARAT, OLEG]);
  });

  it('вышедший из полиса не берёт и не отказывается', () => {
    const [take, decline] = rights(waiting(), company(ANNA));
    expect([take, decline]).toEqual([[OLEG], [OLEG]]);
  });

  it('назначенный без списка: взять может звать только он', () => {
    expect(rights(task)[0]).toEqual([VERA]);
    const polis = company(ANNA);
    const ctx = { task, company: polis, people: new PolisPeople(polis, []) };
    expect(canTake.evaluate({ uuid: LEADER }, ctx)).toMatchObject({
      ...{ allowed: false, rule: 'canTake' },
    });
  });
});

describe('TaskPolicy.canCancel', () => {
  it('автор — член: он и любой организатор, исполнитель — нет', () => {
    const ctx = { task, company: company(ANNA, VERA) };
    expect(who((uuid) => canCancel.evaluate({ uuid }, ctx))).toEqual([
      LEADER,
      MARAT,
      ANNA,
    ]);
  });

  it('автор вышел: только организаторы', () => {
    const ctx = { task, company: company(VERA) };
    expect(who((uuid) => canCancel.evaluate({ uuid }, ctx))).toEqual([
      LEADER,
      MARAT,
    ]);
  });
});

describe('TaskPolicy.canMove', () => {
  it('автор — член: он и любой организатор; исполнитель и прочие члены — нет', () => {
    // Руководитель цели — просто член: прав на её задачи это не даёт.
    const ctx = { task, company: company(ANNA, VERA, ALIEN) };
    expect(who((uuid) => canMove.evaluate({ uuid }, ctx))).toEqual([
      LEADER,
      MARAT,
      ANNA,
    ]);
    expect(canMove.evaluate({ uuid: VERA }, ctx)).toMatchObject({
      allowed: false,
      rule: 'canMove',
    });
  });

  it('автор вышел: только организаторы', () => {
    const ctx = { task, company: company(VERA) };
    expect(who((uuid) => canMove.evaluate({ uuid }, ctx))).toEqual([
      LEADER,
      MARAT,
    ]);
  });
});

describe.each([
  ['canAssign', canAssign],
  ['canChange', canChange],
])('TaskPolicy.%s', (rule, can) => {
  it('автор — член и любой организатор; исполнитель и прочие члены — нет', () => {
    const ctx = { task, company: company(ANNA, VERA, ALIEN) };
    const able = who((uuid) => can.evaluate({ uuid }, ctx));
    expect(able).toEqual([LEADER, MARAT, ANNA]);
    expect(can.evaluate({ uuid: VERA }, ctx)).toMatchObject({
      ...{ allowed: false, rule },
    });
  });

  it('автор вышел: только организаторы', () => {
    const ctx = { task, company: company(VERA) };
    expect(who((uuid) => can.evaluate({ uuid }, ctx))).toEqual([LEADER, MARAT]);
  });
});

describe('TaskPolicy.canReword', () => {
  it('только закрывший: ни исполнитель, ни автор, ни другой организатор', () => {
    const row = expectOk(
      TaskAr.create({ ...CONTENT, assigneeId: VERA }, ANNA, 0),
    );
    expectOk(row.complete(MARAT, 1));
    const { canReword } = TaskPolicy.rules;
    const can = who((uuid) => canReword.evaluate({ uuid }, { task: row }));
    expect(can).toEqual([MARAT]);
  });
});
