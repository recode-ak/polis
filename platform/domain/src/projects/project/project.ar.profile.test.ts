import { describe, expect, it } from 'bun:test';
import { expectErr, expectOk } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  accept,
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
    expect(project.details()).toEqual({ ...was, ...said, ...changedAt });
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
    const project = withStages(['А', 'Б', 'В'], { customer: 'Мастерские' });
    accept(project, 1);
    expectOk(change(project, { customer: 'Клиника' }));
    accept(project, 2);
    expectOk(change(project, { customer: null }));
    accept(project, 3);

    const { stages, customer } = project.details();
    const by = stages.map(({ acceptance }) => [
      acceptance?.basis,
      acceptance?.customer,
    ]);
    expect(by).toEqual([
      ['customer', 'Мастерские'],
      ['customer', 'Клиника'],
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
      progress: details.progress,
      lastMoveAt: undefined,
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
