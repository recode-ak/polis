import { describe, expect, it } from 'bun:test';
import { expectOk } from 'dmg-core/testing';
import type { ProjectAr } from './project.ar';
import {
  create,
  LEADER,
  OLEG,
  repo,
  stageInput,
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
import type { WordsField } from './project.state';

const reason = 'Ждём тексты';

describe('ProjectAr.history', () => {
  it('записи по порядку; слова — объектом, заказчик приёмки — на месте', () => {
    const customer = { customer: 'Мастерские' };
    const project = withFirst('accepted', customer, 'customer');

    const history = project.history();

    expect(history.map(({ no, kind }) => [no, kind])).toEqual([
      [1, 'created'],
      [2, 'stageAdded'],
      [3, 'stageAdded'],
      [4, 'stageStarted'],
      [5, 'stageSubmitted'],
      [6, 'stageAccepted'],
    ]);
    const { ready, where } = submission(1);
    expect(history[4]).toEqual({
      kind: 'stageSubmitted',
      no: 5,
      at: T2,
      by: VERA,
      stage: 1,
      ready: { text: ready, at: T2 },
      where: { text: where, at: T2 },
    });
    expect(history[5]).toMatchObject({
      words: { text: 'всё понятно', at: T3 },
      customer: 'Мастерские',
    });
  });

  it('перенос: было и стало; срока не было или его сняли — поля нет', () => {
    const project = withStages(['Показ']);
    for (const due of ['2027-02-15', '2027-03-01', null]) {
      expectOk(project.moveStageDue({ stage: 1, due, reason }, VERA, T1));
    }

    const [named, moved, dropped] = project.history(T1);

    expect(named).toEqual({
      kind: 'stageDueMoved',
      no: 3,
      at: T1,
      by: VERA,
      stage: 1,
      due: '2027-02-15',
      reason: { text: reason, at: T1 },
      was: {},
    });
    expect(moved).toMatchObject({
      due: '2027-03-01',
      was: { due: '2027-02-15' },
    });
    expect(dropped).toMatchObject({
      due: undefined,
      was: { due: '2027-03-01' },
    });
  });

  it('правка текста: прежнее — только у того, что изменили', () => {
    const project = withStages(['Замысел']);
    const { result, check } = stageInput('Замысел');
    const change = (said: object, at: number) =>
      expectOk(project.changeStage({ stage: 1, ...said, reason }, VERA, at));
    change({ name: 'Суть' }, T1);
    change({ name: 'Смысл', result: 'Текст' }, T2);
    change({ check: 'Прочесть' }, T3);

    const was = project
      .history(T1)
      .map((record) => record.kind === 'stageChanged' && record.was);

    expect(was).toEqual([
      { name: 'Замысел' },
      { name: 'Суть', result },
      { check },
    ]);
  });

  it('деление и удаление — с причиной, части — следом', () => {
    const project = withDue('2027-02-15');
    const parts = [stageInput('Макет'), stageInput('Запуск')];
    expectOk(project.splitStage({ stage: 1, parts, reason }, VERA, T1));
    expectOk(project.removeStage({ stage: 3, reason: 'лишняя' }, VERA, T2));

    const part = { kind: 'stageAdded', splitFrom: 1, due: '2027-02-15' };
    expect(project.history(T1)).toMatchObject([
      { kind: 'stageSplit', stage: 1, reason: { text: reason, at: T1 } },
      { ...part, ...parts[0], stage: 2 },
      { ...part, ...parts[1], stage: 3 },
      { kind: 'stageRemoved', stage: 3, reason: { text: 'лишняя', at: T2 } },
    ]);
  });

  it('с названного мига — записи с него самого; прежнее видно и без старых', () => {
    const project = withDue('2027-02-15');
    const due = '2027-03-01';
    expectOk(project.moveStageDue({ stage: 1, due, reason }, VERA, T2));

    expect(project.history(T2 + 1)).toEqual([]);
    expect(project.history(T2)).toMatchObject([
      { no: 3, due, was: { due: '2027-02-15' } },
    ]);
    expect(project.history(T0)).toHaveLength(3);
  });

  it('исправление: у самой записи — обе редакции, у исправления — было и стало', () => {
    const project = withFirst('submitted');
    const returned = { stage: 1, words: 'Нет цен' };
    expectOk(project.returnStage(returned, LEADER, T3));
    const correct = (text: string, at: number) =>
      expectOk(
        project.correctWords({ record: 6, field: 'words', text }, LEADER, at),
      );
    correct('Нет цен и сроков', T4);
    correct('Нет сроков', T4 + 1);

    const [remark, first, second] = project.history(T3);

    expect(remark).toMatchObject({
      kind: 'stageReturned',
      words: {
        text: 'Нет сроков',
        at: T4 + 1,
        previous: [
          { text: 'Нет цен', at: T3 },
          { text: 'Нет цен и сроков', at: T4 },
        ],
      },
    });
    expect(first).toMatchObject({
      kind: 'wordsCorrected',
      record: 6,
      field: 'words',
      text: 'Нет цен и сроков',
      was: { text: 'Нет цен' },
    });
    expect(second).toMatchObject({
      text: 'Нет сроков',
      was: { text: 'Нет цен и сроков' },
    });
  });
});

describe('ProjectAr.history: исправленные слова у записи каждого вида', () => {
  const stage = 1;
  const { ready, where } = submission(stage);
  /** Две стадии и перемена первой из них — запись 4. */
  const changed = (act: (p: ProjectAr) => unknown) => () => {
    const project = withStages(['Замысел', 'Показ']);
    act(project);
    return project;
  };
  const edit = changed((p) =>
    p.changeStage({ stage, name: 'Суть', reason }, VERA, T3),
  );
  const moved = changed((p) =>
    p.moveStageDue({ stage, due: '2027-03-01', reason }, VERA, T3),
  );
  const split = changed((p) => {
    const parts = [stageInput('Макет'), stageInput('Запуск')];
    expectOk(p.splitStage({ stage, parts, reason }, VERA, T3));
  });
  const removed = changed((p) => p.removeStage({ stage, reason }, VERA, T3));
  /** Проект и перемена в нём — запись 2. */
  const affair = (act: (p: ProjectAr) => unknown) => () => {
    const project = create();
    act(project);
    return project;
  };
  const renamed = affair((p) =>
    p.changeDetails({ name: 'polis', reason }, LEADER, T3),
  );
  const handed = affair((p) =>
    p.assignManager({ managerId: OLEG, reason }, LEADER, T3),
  );
  const stopped = affair((p) => p.stop(reason, LEADER, T3));
  const disconnected = () => {
    const project = create();
    const address = repo('github.com/recode-ak/polis');
    expectOk(project.connectRepo(address, VERA, T2));
    const input = { repo: address, reason };
    expectOk(project.disconnectRepo(input, VERA, T3));
    return project;
  };
  const submitted = () => withFirst('submitted');
  const accepted = () => withFirst('accepted');

  it.each<[string, () => ProjectAr, number, WordsField, string, number]>([
    ['причина правки', edit, 4, 'reason', reason, T3],
    ['причина переноса', moved, 4, 'reason', reason, T3],
    ['причина деления', split, 4, 'reason', reason, T3],
    ['причина удаления', removed, 4, 'reason', reason, T3],
    ['причина правки проекта', renamed, 2, 'reason', reason, T3],
    ['причина смены ведущего', handed, 2, 'reason', reason, T3],
    ['причина отключения', disconnected, 3, 'reason', reason, T3],
    ['причина остановки', stopped, 2, 'reason', reason, T3],
    ['что готово в сдаче', submitted, 5, 'ready', ready, T2],
    ['где посмотреть сдачу', submitted, 5, 'where', where, T2],
    ['слова приёмки', accepted, 6, 'words', 'всё понятно', T3],
  ])('%s', (_, build, record, field, original, at) => {
    const project = build();
    const text = 'исправлено';
    expectOk(project.correctWords({ record, field, text }, VERA, T4));

    const found = project.history().find(({ no }) => no === record);

    expect(found).toHaveProperty(field, {
      text,
      at: T4,
      previous: [{ text: original, at }],
    });
  });
});

describe('ProjectAr.history: дела проекта', () => {
  const change = (project: ProjectAr, said: object, at: number) =>
    expectOk(project.changeDetails({ ...said, reason }, LEADER, at));

  it.each([
    ['имя', { name: 'polis' }, { name: 'open-polis' }],
    ['результат', { result: 'Р' }, { result: 'Любая компания живёт полисом' }],
    ['заказчик', { customer: 'Клиника' }, { customer: 'Мастерские' }],
    ['заказчик снят', { customer: null }, { customer: 'Мастерские' }],
    ['срок', { due: '2027-07-01' }, { due: '2027-06-01' }],
    ['срок снят', { due: null }, { due: '2027-06-01' }],
  ])(
    'правка, %s: стало и было — только у того, что изменили',
    (_, said, was) => {
      const project = create({ customer: 'Мастерские', due: '2027-06-01' });
      change(project, said, T1);

      const [record] = project.history(T1);

      expect(JSON.parse(JSON.stringify(record))).toEqual({
        kind: 'changed',
        no: 2,
        at: T1,
        by: LEADER,
        ...said,
        reason: { text: reason, at: T1 },
        was,
      });
    },
  );

  it('заказчика и срока не было — было null; дальше было — прежняя правка', () => {
    const project = create();
    change(project, { customer: 'Клиника', due: '2027-06-01' }, T1);
    change(project, { customer: null, due: '2027-07-01', name: 'A' }, T2);
    change(project, { customer: 'Мастерские', name: 'B', result: 'Р' }, T3);
    change(project, { due: '2027-08-01' }, T4);

    const was = project
      .history(T1)
      .map((record) => record.kind === 'changed' && record.was);

    expect(was).toEqual([
      { customer: null, due: null },
      { customer: 'Клиника', due: '2027-06-01', name: 'open-polis' },
      { customer: null, name: 'A', result: 'Любая компания живёт полисом' },
      { due: '2027-07-01' },
    ]);
  });

  it('смена ведущего: кого поставили и кто вёл до него, и без старых записей', () => {
    const project = create();
    const assign = (managerId: string, at: number) =>
      expectOk(project.assignManager({ managerId, reason }, LEADER, at));
    assign(OLEG, T1);
    assign(LEADER, T2);

    expect(project.history(T1)).toEqual([
      {
        kind: 'managerAssigned',
        no: 2,
        at: T1,
        by: LEADER,
        managerId: OLEG,
        reason: { text: reason, at: T1 },
        was: { managerId: VERA },
      },
      {
        kind: 'managerAssigned',
        no: 3,
        at: T2,
        by: LEADER,
        managerId: LEADER,
        reason: { text: reason, at: T2 },
        was: { managerId: OLEG },
      },
    ]);
    expect(project.history(T2)).toMatchObject([{ was: { managerId: OLEG } }]);
  });

  it('репозиторий подключили и отключили, проект выполнен', () => {
    const project = withFirst('accepted');
    expectOk(project.removeStage({ stage: 2, reason }, VERA, T3));
    const address = repo('https://github.com/Recode-AK/polis.git');
    expectOk(project.connectRepo(address, VERA, T4));
    expectOk(project.disconnectRepo({ repo: address, reason }, LEADER, T4));
    expectOk(project.complete(LEADER, T4));

    const text = 'github.com/recode-ak/polis';
    expect(project.history(T4)).toEqual([
      { kind: 'repoConnected', no: 8, at: T4, by: VERA, repo: text },
      {
        kind: 'repoDisconnected',
        no: 9,
        at: T4,
        by: LEADER,
        repo: text,
        reason: { text: reason, at: T4 },
      },
      { kind: 'completed', no: 10, at: T4, by: LEADER },
    ]);
  });
});

describe('ProjectAr.peopleIds: и те, кого в стадиях не видно', () => {
  it('ведущий, который ничего не записал', () => {
    const project = create();
    expect(project.isRecordedBy(1, VERA)).toBe(false);
    expect(project.peopleIds()).toContain(VERA);
  });

  it('прежний ведущий и новый, которые ничего не записали', () => {
    const project = create();
    for (const managerId of [OLEG, LEADER]) {
      expectOk(project.assignManager({ managerId, reason }, LEADER, T1));
    }
    expect(new Set(project.peopleIds())).toEqual(new Set([VERA, OLEG, LEADER]));
  });

  it('автор возврата', () => {
    const project = withFirst('submitted');
    const returned = { stage: 1, words: 'Нет цен' };
    expectOk(project.returnStage(returned, OLEG, T3));
    expect(project.peopleIds()).toContain(OLEG);
  });
});
