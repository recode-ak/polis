import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  accept,
  allAccepted,
  create,
  expectUntouched,
  LEADER,
  lastRecord,
  OLEG,
  repo,
  submission,
  T0,
  T1,
  T2,
  T3,
  T4,
  VERA,
  withDue,
  withFirst,
  withStages,
} from './project.ar.fixture';

const reason = 'Заказчик попросил';

const change = (project: ProjectAr, said: object, at = T1) =>
  project.changeDetails({ ...said, reason }, LEADER, at);

const assign = (project: ProjectAr, managerId: string, at = T1) =>
  project.assignManager({ managerId, reason }, LEADER, at);

const POLIS_REPO = 'github.com/recode-ak/polis';

/** Переносы срока проекта: в нём самом и в списке. */
const moves = (project: ProjectAr) => [
  project.details().dueMoves,
  project.summary().dueMoves,
];

describe('ProjectAr.changeDetails', () => {
  const before = { customer: 'Мастерские', due: '2027-06-01' };

  it.each([
    ['имя', { name: 'polis' }],
    ['регистр имени', { name: 'Open-Polis' }],
    ['результат', { result: 'Работает' }],
    ['заказчик', { customer: 'Клиника' }],
    ['срок', { due: '2027-07-01' }],
  ])('%s: новое, остальное прежнее; в записи — только оно', (_, said) => {
    const project = create(before);
    const was = project.details();

    expectOk(change(project, said));

    const changedAt = 'result' in said ? { resultChangedAt: T1 } : {};
    const moved = 'due' in said ? { dueMoves: 1 } : {};
    const now = { ...was, ...said, ...changedAt, ...moved };
    expect(project.details()).toEqual(now);
    const { kind, no, at, by, ...own } = lastRecord(project) ?? {};
    expect([kind, no, at, by]).toEqual(['changed', 2, T1, LEADER]);
    expect(JSON.parse(JSON.stringify(own))).toEqual({ ...said, reason });
    expect(project.pullEvents()).toEqual([]);
  });

  it.each([
    ['результат', 'result', 'Работает', 'Любая компания живёт полисом'],
    ['заказчик', 'customer', 'Клиника', 'Мастерские'],
    ['срок', 'due', '2027-07-01', '2027-06-01'],
  ])('%s: вернуть прежнее можно, и это видно', (_, field, next, first) => {
    const project = create(before);
    expectOk(change(project, { [field]: next }, T1));

    expectOk(change(project, { [field]: first }, T2));

    expect(project.details()).toHaveProperty(field, first);
    expect(lastRecord(project)).toHaveProperty(field, first);
    const [back] = project.history(T2);
    expect(back?.kind === 'changed' && back.was).toHaveProperty(field, next);
  });

  it('всё сразу, а часть — прежняя: в записи только новое', () => {
    const project = create(before);
    const { name, result } = project.details();
    const said = { name, result, customer: 'Клиника', due: before.due };

    expectOk(change(project, said));

    const { customer, ...rest } = JSON.parse(
      JSON.stringify(lastRecord(project)),
    );
    expect(customer).toBe('Клиника');
    expect(Object.keys(rest).sort()).toEqual(
      ['kind', 'no', 'at', 'by', 'reason'].sort(),
    );
  });

  it('заказчика и срок сняли — их нет, а в записи null', () => {
    const project = create(before);

    expectOk(change(project, { customer: null, due: null }));

    const { customer, due } = project.details();
    expect([customer, due]).toEqual([undefined, undefined]);
    expect(lastRecord(project)).toMatchObject({ customer: null, due: null });
  });

  it.each([
    ['ничего не названо', {}],
    ['имя то же', { name: 'open-polis' }],
    ['результат тот же', { result: 'Любая компания живёт полисом' }],
    ['заказчик тот же', { customer: 'Мастерские' }],
    ['срок тот же', { due: '2027-06-01' }],
  ])('%s — PROJECT_NOTHING_CHANGED', (_, said) => {
    const project = create(before);
    expectErr(change(project, said), 'PROJECT_NOTHING_CHANGED');
    expectUntouched(project, 1);
  });

  it('снять неназванное — PROJECT_NOTHING_CHANGED', () => {
    const project = create();
    for (const said of [{ customer: null }, { due: null }]) {
      expectErr(change(project, said), 'PROJECT_NOTHING_CHANGED');
    }
    expectUntouched(project, 1);
  });

  it('день правки результата — последней; правка имени его не двигает', () => {
    const project = create();
    expectOk(change(project, { result: 'Раз' }, T1));
    expectOk(change(project, { result: 'Два' }, T2));
    expectOk(change(project, { name: 'polis' }, T3));
    expect(project.details().resultChangedAt).toBe(T2);
  });

  it('первый срок — первый названный, хоть его сдвинули, сняли и назвали снова', () => {
    const project = create();
    expect(project.details().firstDue).toBeUndefined();
    const dues = ['2027-06-01', '2027-07-01', null, '2027-08-01'];
    const seen = dues.map((due) => {
      expectOk(change(project, { due }));
      const now = project.details();
      return [now.firstDue, now.due];
    });
    expect(seen).toEqual([
      ['2027-06-01', '2027-06-01'],
      ['2027-06-01', '2027-07-01'],
      ['2027-06-01', undefined],
      ['2027-06-01', '2027-08-01'],
    ]);
  });

  it('первый срок назван при заведении — он и остаётся', () => {
    const project = create(before);
    expectOk(change(project, { due: '2027-07-01' }));
    expect(project.details().firstDue).toBe('2027-06-01');
  });

  it.each([
    ['заведён со сроком', before, [], 0],
    ['назван впервые', {}, ['2027-06-01'], 0],
    ['назван и сдвинут', {}, ['2027-06-01', '2027-07-01'], 1],
    ['сдвинут и возвращён', before, ['2027-07-01', before.due], 2],
    ['снят и назван', before, [null, '2027-07-01'], 2],
    ['снят и назван прежним', before, [null, before.due], 2],
  ])('переносы срока проекта: %s', (_, extra, dues, count) => {
    const project = create(extra);
    for (const due of dues) expectOk(change(project, { due }));

    const { dueMoves, firstDue, due, progress } = project.details();

    expect(dueMoves).toBe(count);
    expect([firstDue, due]).toEqual(['2027-06-01', dues.at(-1) ?? before.due]);
    expect(project.summary().dueMoves).toBe(count);
    // Срок стадий — свой счёт.
    expect(progress.dueMoves).toBe(0);
  });

  it('другая правка — не перенос, и вместе с тем же сроком; закрыли — счёт прежний', () => {
    const project = create(before);
    const dueMoves = () => project.details().dueMoves;
    expectOk(change(project, { name: 'А', due: before.due }));
    expect(dueMoves()).toBe(0);
    expectOk(change(project, { due: '2027-07-01' }));
    expectOk(change(project, { name: 'Б', due: '2027-07-01' }));
    expectOk(change(project, { customer: null, result: 'Р' }));
    expect(dueMoves()).toBe(1);

    expectOk(project.stop(reason, LEADER, T4));

    expect([dueMoves(), project.summary().dueMoves]).toEqual([1, 1]);
  });

  it.each([
    ['имя', { name: 'А' }],
    ['результат', { result: 'Р' }],
    ['заказчик', { customer: 'Клиника' }],
    ['заказчик снят', { customer: null }],
  ])(
    'новый срок одной правкой с другим (%s) — всё равно перенос',
    (_, said) => {
      const project = create(before);
      expectOk(change(project, { ...said, due: '2027-07-01' }));
      expect(moves(project)).toEqual([1, 1]);
    },
  );

  it('ведущий, репозиторий, выполнение — счёт переносов прежний', () => {
    const project = allAccepted(before);
    const address = repo(POLIS_REPO);
    expectOk(change(project, { due: '2027-07-01' }));
    expectOk(change(project, { due: before.due }));
    const acts = {
      ведущий: () => assign(project, OLEG, T4),
      подключён: () => project.connectRepo(address, OLEG, T4),
      отключён: () =>
        project.disconnectRepo({ repo: address, reason }, LEADER, T4),
      выполнен: () => project.complete(LEADER, T4),
    };
    for (const [name, act] of Object.entries(acts)) {
      expect(act().ok).toBe(true);
      expect([name, ...moves(project)]).toEqual([name, 2, 2]);
    }
  });

  it('срока нет, правят имя — не перенос; назвали потом — всё ещё впервые', () => {
    const project = create();
    expectOk(change(project, { name: 'А' }));
    expectOk(change(project, { due: '2027-06-01' }));
    expect(project.details().dueMoves).toBe(0);
  });

  it('срок стадии сдвинули — у проекта переноса нет', () => {
    const project = withDue('2027-02-15');
    expectOk(change(project, { due: '2027-06-01' }));
    const moved = { stage: 1, due: '2027-03-01', reason };
    expectOk(project.moveStageDue(moved, VERA, T1));
    const { dueMoves, progress } = project.details();
    expect([dueMoves, progress.dueMoves]).toEqual([0, 1]);
  });

  it('правка проекта, смена ведущего и репозитории — не ход и не перенос', () => {
    const project = withFirst('accepted', before);
    const { lastMoveAt, lastAcceptedAt, progress } = project.details();
    const address = repo(POLIS_REPO);
    expectOk(change(project, { name: 'polis', due: '2027-07-01' }, T4));
    expectOk(assign(project, OLEG, T4));
    expectOk(project.connectRepo(address, OLEG, T4));
    expectOk(project.disconnectRepo({ repo: address, reason }, LEADER, T4));
    expect(project.details()).toMatchObject({
      lastMoveAt,
      lastAcceptedAt,
      progress,
    });
  });

  it('приёмка помнит заказчика своего дня, кто бы ни был потом', () => {
    const names = ['А', 'Б', 'В', 'Г'];
    const project = withStages(names, { customer: 'Мастерские' });
    accept(project, 1, { basis: 'customer' });
    expectOk(change(project, { customer: 'Клиника' }));
    accept(project, 2, { basis: 'customer' });
    accept(project, 3, { basis: 'own' });
    expectOk(change(project, { customer: null }));
    accept(project, 4, { basis: 'own' });

    const { stages, customer } = project.details();
    const by = stages.map(({ acceptance }) => [
      acceptance?.basis,
      acceptance?.customer,
    ]);
    expect(by).toEqual([
      ['customer', 'Мастерские'],
      ['customer', 'Клиника'],
      ['own', undefined],
      ['own', undefined],
    ]);
    expect(customer).toBeUndefined();
  });
});

describe('ProjectAr.hasHeldName', () => {
  it('нынешнее имя и все прежние; имя стадии — нет', () => {
    const project = withStages(['Замысел']);
    expectOk(change(project, { name: 'Портал' }));
    expectOk(change(project, { name: 'Полис' }));
    expectOk(change(project, { result: 'Работает' }));

    const names = ['Open-Polis', ' портал ', 'полис', 'Замысел'];
    expect(names.map((name) => project.hasHeldName(name))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(project.name).toBe('Полис');
  });

  it('вернуть своё прежнее имя можно', () => {
    const project = create();
    expectOk(change(project, { name: 'Портал' }));
    expectOk(change(project, { name: 'open-polis' }));
    expect(project.details().name).toBe('open-polis');
  });
});

describe('ProjectAr.assignManager', () => {
  it('ведёт новый, прежний — уже нет; автор записи — кто сменил', () => {
    const project = create();

    expectOk(assign(project, OLEG));

    expect(project.details().managerId).toBe(OLEG);
    expect([VERA, OLEG].map((id) => project.isManagedBy(id))).toEqual([
      false,
      true,
    ]);
    expect(lastRecord(project)).toEqual({
      kind: 'managerAssigned',
      no: 2,
      at: T1,
      by: LEADER,
      managerId: OLEG,
      reason,
    });
    expect(project.pullEvents()).toEqual([]);
  });

  it('тот же, что и сейчас, — отказ; прежнего вернуть можно', () => {
    const project = create();
    expectErr(assign(project, VERA), 'PROJECT_NOTHING_CHANGED');
    expectUntouched(project, 1);
    expectOk(assign(project, OLEG));
    expectErr(assign(project, OLEG), 'PROJECT_NOTHING_CHANGED');
    expectOk(assign(project, VERA));
    expect(project.isManagedBy(VERA)).toBe(true);
  });
});

describe('репозитории проекта', () => {
  const connect = (project: ProjectAr, said: string, by = VERA, at = T1) =>
    project.connectRepo(repo(said), by, at);
  const disconnect = (project: ProjectAr, said: string) =>
    project.disconnectRepo({ repo: repo(said), reason }, LEADER, T2);

  it('кто подключил и когда — у каждого свои; адрес — в одном виде', () => {
    const project = create();
    expect(project.details().repos).toEqual([]);

    expectOk(connect(project, 'git@github.com:Recode-AK/Polis.git', OLEG));
    expectOk(connect(project, 'gitlab.com/team/app', LEADER, T2));

    expect(project.details().repos).toEqual([
      { repo: POLIS_REPO, by: OLEG, at: T1 },
      { repo: 'gitlab.com/team/app', by: LEADER, at: T2 },
    ]);
    expect(project.pullEvents()).toEqual([]);
  });

  it('ведущего сменили — подключившим остаётся прежний', () => {
    const project = create();
    expectOk(connect(project, POLIS_REPO));

    expectOk(assign(project, OLEG, T2));

    expect(project.details().repos).toEqual([
      { repo: POLIS_REPO, by: VERA, at: T1 },
    ]);
  });

  it('уже подключён, хоть и записан иначе, — PROJECT_NOTHING_CHANGED', () => {
    const project = create();
    expectOk(connect(project, POLIS_REPO));
    const again = connect(project, `https://${POLIS_REPO}`);
    expectErr(again, 'PROJECT_NOTHING_CHANGED');
    expectUntouched(project, 2);
  });

  it('отключили другим написанием — нет только его; подключили снова — новый день', () => {
    const project = create();
    expectOk(connect(project, POLIS_REPO));
    expectOk(connect(project, 'gitlab.com/team/app'));

    expectOk(disconnect(project, `https://${POLIS_REPO}.git`));

    expect(lastRecord(project)).toEqual({
      kind: 'repoDisconnected',
      no: 4,
      at: T2,
      by: LEADER,
      repo: POLIS_REPO,
      reason,
    });
    const other = { repo: 'gitlab.com/team/app', by: VERA, at: T1 };
    expect(project.details().repos).toEqual([other]);

    expectOk(connect(project, POLIS_REPO, OLEG, T3));
    expect(project.details().repos).toEqual([
      other,
      { repo: POLIS_REPO, by: OLEG, at: T3 },
    ]);
  });

  it('не подключён или уже отключён — PROJECT_REPO_NOT_CONNECTED', () => {
    const project = create();
    const missing = expectErr(
      disconnect(project, POLIS_REPO),
      'PROJECT_REPO_NOT_CONNECTED',
    );
    expect(missing.payload).toEqual({ repo: POLIS_REPO });
    expectOk(connect(project, POLIS_REPO));
    expectOk(disconnect(project, POLIS_REPO));
    expectErr(disconnect(project, POLIS_REPO), 'PROJECT_REPO_NOT_CONNECTED');
    expectUntouched(project, 3);
  });

  it('occupies: подключён к открытому — да; отключён или другой — нет', () => {
    const project = create();
    const address = repo(POLIS_REPO);
    expect(project.occupies(address)).toBe(false);
    expectOk(connect(project, POLIS_REPO));
    expect(project.occupies(address)).toBe(true);
    expect(project.occupies(repo('gitlab.com/team/app'))).toBe(false);
    expectOk(disconnect(project, POLIS_REPO));
    expect(project.occupies(address)).toBe(false);
  });
});

describe('ProjectAr.summary', () => {
  it('то же, что у проекта, и ближайший срок; стадий и репозиториев нет', () => {
    const project = withDue('2027-02-15');
    const { nextDue, ...summary } = project.summary();
    const details = project.details();
    expect(details).toMatchObject(summary);
    expect(summary).toEqual({
      projectId: details.projectId,
      since: T0,
      name: 'open-polis',
      customer: undefined,
      managerId: VERA,
      state: 'open',
      closed: undefined,
      due: undefined,
      firstDue: undefined,
      dueMoves: 0,
      progress: details.progress,
      lastMoveAt: undefined,
      lastAcceptedAt: undefined,
    });
    expect(nextDue).toEqual({
      stage: 1,
      name: 'Показ',
      due: '2027-02-15',
      firstDue: '2027-02-15',
    });
  });

  it('ближайший срок — самый ранний среди непринятых, а не первый в плане', () => {
    const project = withStages(['А', 'Б', 'В', 'Г']);
    const due = (stage: number, day: string) =>
      expectOk(project.moveStageDue({ stage, due: day, reason }, VERA, T1));
    due(1, '2027-01-01');
    due(2, '2027-05-01');
    due(3, '2027-02-01');
    due(3, '2027-04-01');
    expect(project.summary().nextDue?.stage).toBe(1);

    accept(project, 1);

    expect(project.summary().nextDue).toEqual({
      stage: 3,
      name: 'В',
      due: '2027-04-01',
      firstDue: '2027-02-01',
    });
    expectOk(project.startStage(3, VERA, T2));
    expect(project.summary().nextDue?.stage).toBe(3);
    expectOk(project.moveStageDue({ stage: 3, due: null, reason }, VERA, T2));
    expect(project.summary().nextDue?.stage).toBe(2);
    expectOk(project.startStage(2, VERA, T3));
    expectOk(project.submitStage(submission(2), VERA, T3));
    expect(project.summary().nextDue?.stage).toBe(2);
  });

  it('день хода в списке — последнего хода, а не приёмки', () => {
    const project = withFirst('accepted');

    expectOk(project.startStage(2, VERA, T4));

    expect(project.summary().lastMoveAt).toBe(T4);
    expect(project.details().lastAcceptedAt).toBe(T3);
  });

  it('день приёмки в списке — последней; нет приёмки — нет дня', () => {
    const project = withStages(['А', 'Б', 'В']);
    const days = () => {
      const { lastMoveAt, lastAcceptedAt } = project.summary();
      return [lastMoveAt, lastAcceptedAt];
    };
    expectOk(project.startStage(3, VERA, T0));
    expect(days()).toEqual([T0, undefined]);
    // Первой приняли вторую в плане: последняя — по дню, а не по месту.
    accept(project, 2, { at: T1 });
    expect(days()).toEqual([T1, T1]);
    accept(project, 1, { at: T2 });
    expect(days()).toEqual([T2, T2]);

    expectOk(project.submitStage(submission(3), VERA, T3));
    expectOk(project.returnStage({ stage: 3, words: 'нет' }, LEADER, T3));
    expectOk(project.submitStage(submission(3), VERA, T4));
    expect(days()).toEqual([T4, T2]);

    expectOk(project.stop(reason, LEADER, T4 + 1));
    expect(days()).toEqual([T4, T2]);
    expect(project.details().lastAcceptedAt).toBe(T2);
  });

  it('сроки равны — та, что раньше в плане', () => {
    const project = withStages(['А', 'Б']);
    const due = '2027-02-01';
    for (const stage of [2, 1]) {
      expectOk(project.moveStageDue({ stage, due, reason }, VERA, T1));
    }
    expect(project.summary().nextDue?.stage).toBe(1);
  });

  it('сроков нет — ближайшего нет; у закрытого — тоже', () => {
    expect(withStages(['А']).summary().nextDue).toBeUndefined();
    const stopped = withDue('2027-02-15');
    expectOk(stopped.stop(reason, LEADER, T1));
    expect(stopped.summary().nextDue).toBeUndefined();
  });
});
