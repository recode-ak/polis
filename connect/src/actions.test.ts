import { afterEach, describe, expect, it } from 'bun:test';
import type { DomainError, Result } from 'dmg-core';
import { expectErr, expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { consumer } from './consumer.fixture';
import { type CompaniesSource, company } from './index';
import { LiveService } from './live-service.fixture';
import { PolisModuleDef } from './polis';
import { ProjectsModuleDef } from './projects';

// Действия из приложения: живой HTTP и компания в памяти, человек напрямую и
// из операции приложения. Правила самих действий — тесты `backend/*`.

/** Анна заводит компанию и передаёт её Вере, которую примет; Борис — член. */
const [ANNA, BORIS, VERA] = [testUuid(1), testUuid(2), testUuid(3)];
const NAMES = new Map([
  [ANNA, 'Анна'],
  [BORIS, 'Борис'],
  [VERA, 'Вера'],
]);
const DUE = '2027-06-01';

const dir = useTempDir('open-polis-actions-');
let service: LiveService | undefined;
afterEach(async () => {
  await service?.down();
  service = undefined;
});

type App = ReturnType<typeof consumer>;
type Opened = { readonly app: App; readonly polisId: string };

/** Мастерская Анны, в ней Борис; Веру знает сервис людей. */
const memorySource = (): CompaniesSource => ({
  companies: [
    company({
      polisId: testUuid('polis'),
      name: 'Мастерская',
      leader: { personId: ANNA, name: 'Анна' },
      members: [{ personId: BORIS, name: 'Борис', voice: false }],
    }),
    company({
      polisId: testUuid('bakery'),
      name: 'Пекарня',
      leader: { personId: VERA, name: 'Вера' },
    }),
  ],
});

const inMemory = async (): Promise<Opened> => ({
  app: consumer(memorySource()),
  polisId: testUuid('polis'),
});

/** То же у живого сервиса — заведено его командой. */
const onService = async (): Promise<Opened> => {
  const people = [...NAMES].map(([uuid, name], at) =>
    person({ uuid, name, telegramId: at + 1 }),
  );
  service = new LiveService(dir().path, { people });
  const made = await service.act(ANNA, 'registerPolis', {
    name: 'Мастерская',
    leaderId: ANNA,
    basis: 'Пример',
  });
  const { polisId } = made as { polisId: string };
  const member = { personId: BORIS, voice: false, basis: 'Пример' };
  await service.act(ANNA, 'acceptMember', { polisId, ...member });
  return { app: consumer({ url: service.url, app: 'shop' }), polisId };
};

const ROUTES = [
  { where: 'живой сервис, человек напрямую', open: onService, how: 'ask' },
  { where: 'живой сервис, из операции', open: onService, how: 'pass' },
  { where: 'в памяти, человек напрямую', open: inMemory, how: 'ask' },
  { where: 'в памяти, из операции', open: inMemory, how: 'pass' },
] as const;

const MODULES = [PolisModuleDef, ProjectsModuleDef];

const actionsOf = (forPeople: boolean) =>
  MODULES.flatMap(({ name, useCases }) =>
    useCases
      .filter(({ type }) => type === 'command')
      .filter(
        ({ callers }) => callers.some((by) => by === 'user') === forPeople,
      )
      .map((uc) => `${name}.${uc.name}`),
  ).sort();
/** Действия — из договора: новое без шага в истории ниже не пройдёт. */
const ACTIONS = actionsOf(true);

it('человеку закрыты ровно эти: их зовёт само приложение, `owner-app.test.ts`', () => {
  expect(actionsOf(false)).toEqual(
    ['closeAppTask', 'importGoal', 'openAppTask', 'syncAppTasks'].map(
      (name) => `projects.${name}`,
    ),
  );
});

/** Кто и что сделал дальше; номера — из прошлых ответов. */
type Step = readonly [who: string, action: string, input: object];

const plan = { result: 'Готово', check: 'Посмотреть' };
const reason = 'Договорились';
const basis = 'Решили вместе';
const MINUTES = 'Решили на собрании.\nПротокол — example.org/2';

/**
 * Действия компании: каждое по разу, смена руководителя — дважды. Руководит с
 * середины Вера, Анна дальше действует как организатор; в `partings` она снова
 * руководитель, а Вера уходит.
 */
const beginnings = (polisId: string): Step[] => [
  [ANNA, 'polis.setVoicePath', { polisId, text: 'Сделать дело' }],
  [ANNA, 'polis.renamePolis', { polisId, name: 'Мастерская 2' }],
  [ANNA, 'polis.describePolis', { polisId, description: 'Чиним мебель' }],
  [
    ANNA,
    'polis.acceptMember',
    { polisId, personId: VERA, voice: false, basis },
  ],
  [ANNA, 'polis.grantVoice', { polisId, personId: VERA, basis }],
  [ANNA, 'polis.addOrganizer', { polisId, personId: VERA, basis }],
  [ANNA, 'polis.changeLeader', { polisId, personId: VERA, basis: MINUTES }],
  [ANNA, 'polis.correctBasis', { polisId, record: 9, basis: `${MINUTES}5` }],
];
const partings = (polisId: string): Step[] => [
  [
    ANNA,
    'polis.foundPolis',
    {
      ...{ parentId: polisId, polisId: testUuid('team'), kind: 'project' },
      ...{ name: 'Команда', leaderId: VERA, basis },
    },
  ],
  [ANNA, 'polis.enterPolis', { polisId: testUuid('team'), basis }],
  [ANNA, 'polis.changeLeader', { polisId, personId: ANNA, basis }],
  [ANNA, 'polis.removeOrganizer', { polisId, personId: VERA, basis }],
  [ANNA, 'polis.revokeVoice', { polisId, personId: VERA, basis }],
  [ANNA, 'polis.excludeMember', { polisId, personId: VERA, basis }],
  [BORIS, 'polis.leavePolis', { polisId }],
];

/** Участники — Борис, когда вышел из членов, и Вера, которую исключили. */
const participation = (polisId: string): Step[] => {
  const boris = { polisId, personId: BORIS };
  const vera = { polisId, personId: VERA };
  return [
    [ANNA, 'polis.openEnrollment', { polisId }],
    [BORIS, 'polis.joinPolis', { polisId, periodId: testUuid('p1') }],
    [ANNA, 'polis.closeEnrollment', { polisId }],
    [ANNA, 'polis.addParticipant', { ...vera, periodId: testUuid('p2') }],
    [BORIS, 'polis.leaveParticipation', { polisId }],
    [ANNA, 'polis.endParticipation', { ...vera, basis }],
    [ANNA, 'polis.setOutcome', { ...boris, outcome: 'Пройден' }],
  ];
};

/** Ведёт Вера, которую только что приняли: «Проекты» это уже знают. */
const creation = (polisId: string, name: string): Step => [
  ANNA,
  'projects.createProject',
  { polisId, name, result: 'Заказы приходят с сайта', managerId: VERA },
];
const course = (projectId: string): Step[] => {
  const first = { projectId, stage: 1 };
  const second = { projectId, stage: 2 };
  const sent = { ...first, ready: 'Текст', where: 'example.org' };
  const parts = ['Вёрстка', 'Отправка'].map((name) => ({ name, ...plan }));
  return [
    [VERA, 'projects.changeProject', { projectId, due: DUE, reason }],
    [ANNA, 'projects.assignAcceptor', { projectId, acceptorId: ANNA, reason }],
    [VERA, 'projects.addStage', { projectId, name: 'Замысел', ...plan }],
    [VERA, 'projects.addStage', { projectId, name: 'Форма', ...plan }],
    [VERA, 'projects.changeStage', { ...second, name: 'Форма заказа', reason }],
    [VERA, 'projects.moveStageDue', { ...second, due: DUE, reason }],
    [VERA, 'projects.splitStage', { ...second, parts, reason }],
    [VERA, 'projects.removeStage', { projectId, stage: 3, reason }],
    [VERA, 'projects.removeStage', { projectId, stage: 4, reason }],
    [VERA, 'projects.startStage', first],
    [VERA, 'projects.submitStage', sent],
    [ANNA, 'projects.returnStage', { ...first, words: 'Нет цен' }],
    [VERA, 'projects.submitStage', sent],
    [ANNA, 'projects.acceptStage', { ...first, words: 'Да', basis: 'own' }],
    [
      VERA,
      'projects.correctWords',
      { projectId, record: 2, field: 'reason', text: 'Добавили оплату' },
    ],
    [ANNA, 'projects.assignManager', { projectId, managerId: BORIS, reason }],
    [ANNA, 'projects.completeProject', { projectId }],
  ];
};

/** Цель внутри цели: ведёт и принимает Вера — внешняя её. */
const MENU = testUuid('goal-menu');
const nesting = (goalId: string): Step[] => {
  const goal = { projectId: MENU };
  const made = { goalId, ...goal, name: 'Меню', ...plan };
  const sent = { ...goal, ready: 'Текст', where: 'example.org' };
  return [
    [VERA, 'projects.addGoal', made],
    [VERA, 'projects.startGoal', goal],
    [VERA, 'projects.submitGoal', sent],
    [VERA, 'projects.returnGoal', { ...goal, words: 'Нет цен' }],
    [VERA, 'projects.submitGoal', sent],
    [VERA, 'projects.acceptGoal', { ...goal, words: 'Да', basis: 'own' }],
  ];
};

/** Три задачи Борису, пока он член: выполнил, отказался, отменила Анна. */
const DONE = testUuid('task-done');
const DECLINED = testUuid('task-declined');
const CANCELLED = testUuid('task-cancelled');
const MOVED = testUuid('task-moved');
const LISTED = testUuid('task-listed');
const GROWN = testUuid('task-grown');
const errands = (polisId: string, goalId: string): Step[] => [
  ...[DONE, DECLINED, CANCELLED].map(
    (taskId): Step => [
      ANNA,
      'projects.createTask',
      { taskId, polisId, text: 'Купить клей', due: DUE, assigneeId: BORIS },
    ],
  ),
  [BORIS, 'projects.completeTask', { taskId: DONE, words: 'Купил' }],
  [BORIS, 'projects.sayTaskWords', { taskId: DONE, text: 'Купил два' }],
  [BORIS, 'projects.declineTask', { taskId: DECLINED, reason }],
  [ANNA, 'projects.cancelTask', { taskId: CANCELLED, reason }],
  [
    BORIS,
    'projects.createTask',
    { taskId: MOVED, polisId, goalId, text: 'Замеры', assigneeId: BORIS },
  ],
  [BORIS, 'projects.moveTask', { taskId: MOVED, goalId: null }],
  [BORIS, 'projects.moveTask', { taskId: MOVED, goalId }],
  [
    ANNA,
    'projects.createTask',
    { taskId: LISTED, polisId, text: 'Вывеска', personIds: [BORIS, VERA] },
  ],
  [BORIS, 'projects.takeTask', { taskId: LISTED }],
  [BORIS, 'projects.declineTask', { taskId: LISTED, reason }],
  [ANNA, 'projects.changeTask', { taskId: LISTED, due: DUE }],
  [ANNA, 'projects.assignTask', { taskId: LISTED, assigneeId: BORIS, reason }],
  [BORIS, 'projects.completeTask', { taskId: LISTED }],
  [BORIS, 'projects.sayTaskWords', { taskId: LISTED, text: 'Повесил' }],
  [BORIS, 'projects.eraseTaskWords', { taskId: LISTED }],
  [ANNA, 'projects.moveProject', { projectId: goalId, current: true }],
  [
    ANNA,
    'projects.createTask',
    { taskId: GROWN, polisId, text: 'Склад', personIds: [BORIS, VERA] },
  ],
];

/** Кто записал: имя, а не uuid, — так расхождение видно сразу. */
const authors = (
  records: readonly { kind: string; by?: { personId: string } }[],
) =>
  records.map(({ kind, by }) => `${kind} — ${NAMES.get(by?.personId ?? '')}`);

describe.each(ROUTES)('действия: $where', ({ open, how }) => {
  /** Шаг человека; из операции — сначала без него: отказ и никакого следа. */
  const take = async (app: App, [who, action, input]: Step) => {
    const [module = '', uc = ''] = action.split('.');
    if (how === 'pass') {
      const nobody = await app.pass(module, uc, input);
      expect([action, codeOf(nobody)]).toEqual([action, 'ACCESS_DENIED']);
    }
    const res = await app[how](module, uc, input, who);
    expect([action, codeOf(res)]).toEqual([action, 'ok']);
    return expectOk(res as Result<unknown, DomainError>);
  };

  it('каждое действие договора исполнено, автор записи — человек', async () => {
    const { app, polisId } = await open();
    const taken: string[] = [];
    const go = async (steps: readonly Step[]) => {
      for (const step of steps) {
        await take(app, step);
        taken.push(step[1]);
      }
    };
    const create = async (name: string) => {
      const made = await take(app, creation(polisId, name));
      taken.push('projects.createProject');
      return (made as { projectId: string }).projectId;
    };

    await go(beginnings(polisId));
    const site = await create('Сайт');
    await go(course(site));
    const till = await create('Касса');
    await go([[ANNA, 'projects.stopProject', { projectId: till, reason }]]);
    const twin = await create('Витрина');
    await go([[ANNA, 'projects.cancelProject', { projectId: twin, reason }]]);
    const talk = await create('Опрос');
    const words = 'Ответили все';
    await go([
      [ANNA, 'projects.completeProject', { projectId: talk, words }],
      [
        ANNA,
        'projects.correctWords',
        { projectId: talk, record: 2, field: 'words', text: 'Ответили 12' },
      ],
    ]);
    const shop = await create('Магазин');
    await go(nesting(shop));
    const shed = await create('Цех');
    await go(errands(polisId, shed));
    const current = async () =>
      expectOk(
        (await app.ask(
          ...(['projects', 'getCurrent', { polisId }, ANNA] as const),
        )) as Result<{ goals: object[]; tasks: object[] }, DomainError>,
      );
    expect(await current()).toMatchObject({
      goals: [{ projectId: shed, current: true, manager: { name: 'Вера' } }],
      tasks: [{ taskId: GROWN, state: 'waiting' }],
    });
    const goal = { taskId: GROWN, result: 'Полки стоят', managerId: ANNA };
    const store = await take(app, [ANNA, 'projects.turnIntoGoal', goal]);
    taken.push('projects.turnIntoGoal');
    const { projectId: depot } = store as { projectId: string };
    const early = { projectId: shed, reason };
    const held = await app[how]('projects', 'stopProject', early, ANNA);
    const { payload: inside } = expectErr(
      held as Result<unknown, DomainError>,
      'PROJECT_INSIDE_OPEN',
    );
    const left = [{ taskId: MOVED, text: 'Замеры', personIds: [BORIS] }];
    expect(inside).toMatchObject({ projects: [], polises: [], tasks: left });
    await go([[ANNA, 'projects.completeTask', { taskId: MOVED }]]);
    await go(partings(polisId));
    const own = { projectId: shed, ownPolisId: testUuid('team'), reason };
    await go([[ANNA, 'projects.giveOwnPolis', own]]);
    await go(participation(polisId));
    const [ward, care] = [testUuid('ward'), testUuid('care')];
    const place = { parentId: polisId, polisId: ward, kind: 'project' };
    const work = { polisId, projectId: care, ownPolisId: ward };
    await go([
      [
        ANNA,
        'polis.foundPolis',
        { ...place, name: 'Уход', leaderId: ANNA, basis },
      ],
      [
        ANNA,
        'projects.createProject',
        { ...work, name: 'Уход', result: 'Чинят по записи' },
      ],
      [
        ANNA,
        'projects.changePolisKind',
        { polisId: ward, kind: 'company', basis },
      ],
    ]);

    expect([...new Set(taken)].sort()).toEqual(ACTIONS);
    const history = expectOk(await app.history(polisId));
    expect(authors(history.records)).toEqual([
      'registered — Анна',
      'accepted — Анна',
      'voicePath — Анна',
      'renamed — Анна',
      'described — Анна',
      'accepted — Анна',
      'voiceGranted — Анна',
      'organizerAdded — Анна',
      'leaderChanged — Анна',
      'wordsCorrected — Анна',
      'leaderChanged — Анна',
      'organizerRemoved — Анна',
      'voiceRevoked — Анна',
      'excluded — Анна',
      'left — Борис',
      'enrollmentOpened — Анна',
      'participantJoined — Борис',
      'enrollmentClosed — Анна',
      'participantAdded — Анна',
      'participantLeft — Борис',
      'participationEnded — Анна',
      'outcomeSet — Анна',
    ]);
    const asked = await app.ask('polis', 'getParticipants', { polisId }, ANNA);
    expect(expectOk(asked as Result<unknown, DomainError>)).toMatchObject({
      participants: [
        {
          person: { personId: BORIS, name: 'Борис' },
          periods: [{ periodId: testUuid('p1'), gone: { how: 'left' } }],
          outcome: { text: 'Пройден', by: { personId: ANNA, name: 'Анна' } },
        },
        {
          person: { personId: VERA, name: 'Вера' },
          periods: [{ periodId: testUuid('p2'), gone: { how: 'ended' } }],
        },
      ],
    });
    expect(history).toMatchObject({ object: 'polis' });
    expect(history.records[8]).toMatchObject({
      person: { personId: VERA, name: 'Вера' },
      previousLeader: { personId: ANNA, name: 'Анна' },
      basis: { text: `${MINUTES}5`, previous: [{ text: MINUTES }] },
    });
    const team = expectOk(await app.history(testUuid('team')));
    expect(team.records.at(-1)).toMatchObject({
      ...{ kind: 'entered', by: { personId: ANNA }, basis: { text: basis } },
      from: { polisId, name: 'Мастерская 2' },
    });
    expect(expectOk(await app.history(shed)).records.at(-1)).toMatchObject({
      ...{ kind: 'ownPolisGiven', manager: { personId: VERA, name: 'Вера' } },
      ...{ ownPolis: { polisId: testUuid('team'), name: 'Команда' } },
      ...{ reason: { text: reason }, current: false },
      was: { manager: { personId: VERA }, current: true },
    });
    expect(await current()).toMatchObject({
      goals: [{ projectId: depot, name: 'Склад', manager: { name: 'Анна' } }],
      tasks: [],
    });
    expect(expectOk(await app.history(depot)).records).toMatchObject([
      { kind: 'created', fromTask: { taskId: GROWN, text: 'Склад' } },
    ]);
    expect(expectOk(await app.history(GROWN)).records.at(-1)).toMatchObject({
      ...{ kind: 'became', projectId: depot, by: { name: 'Анна' } },
    });
    const menu = expectOk(await app.history(MENU)).records;
    expect(authors(menu)).toEqual([
      'created — Вера',
      'goalStarted — Вера',
      'goalSubmitted — Вера',
      'goalReturned — Вера',
      'goalSubmitted — Вера',
      'completed — Вера',
    ]);
    expect(menu[0]).toMatchObject({
      goal: { projectId: shop, name: 'Магазин' },
    });
    const { object, records } = expectOk(await app.history(site));
    expect(object).toBe('project');
    expect(authors(records)).toEqual([
      'created — Анна',
      'changed — Вера',
      'acceptorAssigned — Анна',
      'stageAdded — Вера',
      'stageAdded — Вера',
      'stageChanged — Вера',
      'stageDueMoved — Вера',
      'stageSplit — Вера',
      'stageAdded — Вера',
      'stageAdded — Вера',
      'stageRemoved — Вера',
      'stageRemoved — Вера',
      'stageStarted — Вера',
      'stageSubmitted — Вера',
      'stageReturned — Анна',
      'stageSubmitted — Вера',
      'stageAccepted — Анна',
      'wordsCorrected — Вера',
      'managerAssigned — Анна',
      'completed — Анна',
    ]);
    expect(records[1]).toMatchObject({
      reason: { text: 'Добавили оплату', previous: [{ text: reason }] },
      was: { due: null },
    });
    const last = async (projectId: string, no = 1) =>
      expectOk(await app.history(projectId)).records[no];
    expect(await last(till)).not.toHaveProperty('cancelled');
    expect(await last(twin)).toMatchObject({
      ...{ kind: 'stopped', cancelled: true, reason: { text: reason } },
    });
    expect(await last(talk)).toMatchObject({
      kind: 'completed',
      words: { text: 'Ответили 12', previous: [{ text: words }] },
    });
    const endings = [
      [DONE, ['created — Анна', 'completed — Борис']],
      [DECLINED, ['created — Анна', 'declined — Борис']],
      [CANCELLED, ['created — Анна', 'cancelled — Анна']],
    ] as const;
    for (const [taskId, said] of endings) {
      const task = expectOk(await app.history(taskId));
      expect([task.object, authors(task.records)]).toEqual(['task', [...said]]);
      expect(task.records[0]).toMatchObject({
        ...{ polisId, text: 'Купить клей', due: DUE },
        assignee: { personId: BORIS, name: 'Борис' },
      });
    }
    expect(expectOk(await app.history(CANCELLED)).records[1]).toMatchObject({
      reason: { text: reason },
    });
    const outer = { projectId: shed, name: 'Цех' };
    expect(expectOk(await app.history(MOVED)).records).toMatchObject([
      { kind: 'created', goal: outer },
      { kind: 'moved', goal: null, was: { goal: outer } },
      { kind: 'moved', goal: outer, was: { goal: null } },
      { kind: 'completed' },
    ]);
    const all = await app.ask('projects', 'listTasks', { polisId }, ANNA);
    expect(expectOk(all as Result<unknown, DomainError>)).toMatchObject([
      {
        ...{ taskId: DONE, state: 'done' },
        closed: { words: { text: 'Купил два', previous: [{ text: 'Купил' }] } },
      },
      { taskId: DECLINED, closed: { reason: { text: reason } } },
      { taskId: CANCELLED, state: 'cancelled' },
      {
        ...{ taskId: LISTED, state: 'done', due: DUE },
        closed: { wordsErasedAt: expect.any(Number) },
      },
      { taskId: GROWN, state: 'became', closed: { projectId: depot } },
      { taskId: MOVED, goal: outer, assignee: { left: false } },
    ]);
    const boris = { personId: BORIS, name: 'Борис' };
    const both = [boris, { personId: VERA, name: 'Вера' }];
    const listing = expectOk(await app.history(LISTED)).records;
    expect(listing).toMatchObject([
      { kind: 'created', people: both },
      { kind: 'taken', by: boris },
      { kind: 'declined', by: boris, waits: true },
      { kind: 'changed', due: DUE, was: { due: null } },
      { kind: 'assigned', assignee: boris, was: { people: [both[1]] } },
      { kind: 'completed', by: boris },
    ]);
    const errand = await app.ask(
      ...(['projects', 'getTask', { taskId: DECLINED }, ANNA] as const),
    );
    expect(expectOk(errand as Result<unknown, DomainError>)).toMatchObject({
      ...{ polis: { polisId, name: 'Мастерская 2' }, state: 'declined' },
      ...{ author: { name: 'Анна' }, vacant: false },
      // Борис с тех пор вышел, а исполнителем остался; left — об открытых.
      assignee: { person: { name: 'Борис' }, how: 'assigned', left: false },
      closed: { by: { name: 'Борис' }, reason: { text: reason } },
    });
    const listed = await app.ask('projects', 'listProjects', { polisId }, ANNA);
    expect(expectOk(listed as Result<unknown, DomainError>)).toMatchObject([
      { projectId: site, state: 'completed' },
      { projectId: till, state: 'stopped', closed: { reason: {} } },
      { projectId: twin, state: 'stopped', closed: { cancelled: true } },
      {
        ...{ projectId: talk, state: 'completed' },
        closed: { words: { text: 'Ответили 12' } },
      },
      { projectId: shop, state: 'open' },
      { projectId: depot, current: true, state: 'open' },
      { projectId: shed, ownPolisId: testUuid('team'), state: 'open' },
      {
        ...{ projectId: care, ownPolisId: ward, state: 'stopped' },
        ...{ manager: { personId: ANNA }, closed: { became: 'company' } },
      },
    ]);
    const became = expectOk(await app.history(ward)).records.at(-1);
    expect(became).toMatchObject({
      ...{ kind: 'kindChanged', polisKind: 'company', by: { personId: ANNA } },
      ...{ basis: { text: basis }, was: { polisKind: 'project' } },
    });
    expect(await last(care)).toMatchObject({
      ...{ kind: 'stopped', became: 'company', reason: { text: basis } },
    });
    const again = { projectId: twin, reason };
    const res = await app[how]('projects', 'cancelProject', again, ANNA);
    const { payload } = expectErr(
      res as Result<unknown, DomainError>,
      'PROJECT_CLOSED',
    );
    expect(payload).toMatchObject({ state: 'stopped', cancelled: true });
    // События между приложениями не ходят: и в памяти тоже.
    expect(app.published).toEqual([]);
    expect(app.logs).toEqual([]);
  });

  it('руководитель проекта переносит срок своего; чужой — отказ говорит, кто может', async () => {
    const { app, polisId } = await open();
    const lead = { polisId, name: 'Сайт', result: 'Есть' };
    const make = async (name: string, managerId: string) => {
      const input = { ...lead, name, managerId };
      const made = await take(app, [ANNA, 'projects.createProject', input]);
      return (made as { projectId: string }).projectId;
    };
    const own = await make('Сайт', BORIS);
    const alien = await make('Касса', ANNA);

    await take(app, [
      BORIS,
      'projects.changeProject',
      { projectId: own, due: DUE, reason },
    ]);
    const denied = await app[how](
      'projects',
      'changeProject',
      { projectId: alien, due: DUE, reason },
      BORIS,
    );

    const { records } = expectOk(await app.history(own));
    expect(records.at(-1)).toMatchObject({
      kind: 'changed',
      by: { personId: BORIS },
    });
    const { payload } = expectErr(
      denied as Result<unknown, DomainError>,
      'ACCESS_DENIED',
    );
    expect(payload).toMatchObject({
      denyMessage:
        'Это может только организатор полиса, который управляет делом, или руководитель проекта, а у вложенной цели — и любой цели над ней. У проекта со своим полисом это его полис: нужно решать — стань организатором полиса проекта.',
    });
    expect(expectOk(await app.project(alien)).due).toBeUndefined();
  });

  it('полис внутри и проект с ним: id дало приложение, ведёт руководитель полиса; повтор — «уже так»', async () => {
    const { app, polisId } = await open();
    const [team, deal] = [testUuid('team'), testUuid('deal')];
    const steps = [
      [
        'polis.foundPolis',
        {
          ...{ parentId: polisId, polisId: team, kind: 'project' },
          ...{ name: 'Команда', leaderId: VERA, basis },
        },
        'POLIS_ID_TAKEN',
      ],
      [
        'projects.createProject',
        {
          ...{ polisId, projectId: deal, ownPolisId: team },
          ...{ name: 'Сайт', result: 'Есть' },
        },
        'PROJECT_ID_TAKEN',
      ],
    ] as const;
    for (const [action, input] of steps) await take(app, [ANNA, action, input]);

    expect(expectOk(await app.project(deal))).toMatchObject({
      ...{ ownPolisId: team, polis: { polisId } },
      manager: { personId: VERA, name: 'Вера' },
    });
    for (const [action, input, code] of steps) {
      const [module = '', uc = ''] = action.split('.');
      const again = await app[how](module, uc, input, ANNA);
      expect([action, codeOf(again)]).toEqual([action, code]);
    }
  });

  it('проект закрыт — закрыт и его полис, люди в компании; завести внутри — отказ понятен', async () => {
    const { app, polisId } = await open();
    const [team, deal] = [testUuid('team'), testUuid('deal')];
    const place = { parentId: polisId, polisId: team, kind: 'project' };
    const own = { polisId, projectId: deal, ownPolisId: team };
    const voiced = { polisId: team, personId: BORIS, voice: true, basis };
    const words = 'Сайт открыт';
    await take(app, [
      ANNA,
      'polis.foundPolis',
      { ...place, name: 'Команда', leaderId: VERA, basis },
    ]);
    const site = { ...own, name: 'Сайт', result: 'Есть' };
    await take(app, [ANNA, 'projects.createProject', site]);
    await take(app, [VERA, 'polis.acceptMember', voiced]);

    const done = { projectId: deal, words };
    const answer = await take(app, [VERA, 'projects.completeProject', done]);

    expect(answer).toEqual({
      moved: [VERA, BORIS].map((personId) => ({ personId, voice: true })),
    });
    const closed = { basis: 'Проект «Сайт» выполнен' };
    expect(expectOk(await app.polis({ polisId: team }))).toMatchObject({
      closed,
    });
    const parent = expectOk(await app.polis({ polisId }));
    expect(parent.inside).toMatchObject([{ polisId: team, closed }]);
    expect(
      parent.members.map(({ person, voice }) => [person.name, voice]),
    ).toEqual([
      ['Анна', true],
      ['Борис', true],
      ['Вера', true],
    ]);
    const { records } = expectOk(await app.history(polisId));
    const from = { polisId: team, name: 'Команда' };
    const moved = { kind: 'moved', by: { personId: VERA }, voice: true, from };
    expect(records.slice(-2)).toMatchObject([
      { ...moved, person: { personId: VERA } },
      { ...moved, person: { personId: BORIS } },
    ]);

    const next = { parentId: team, kind: 'project', name: 'Ещё' };
    const input = { ...next, leaderId: VERA, basis };
    const res = await app[how]('polis', 'foundPolis', input, VERA);
    expect(codeOf(res)).toBe('POLIS_CLOSED');
  });

  it('причину можно не назвать, но срок без неё — только впервые', async () => {
    const { app, polisId } = await open();
    const lead = { polisId, name: 'Сайт', result: 'Есть', managerId: BORIS };
    const made = await take(app, [ANNA, 'projects.createProject', lead]);
    const { projectId } = made as { projectId: string };
    const stage = { projectId, stage: 1 };
    for (const [action, input] of [
      ['addStage', { projectId, name: 'Фарма', ...plan }],
      ['changeProject', { projectId, name: 'Витрина', due: DUE }],
      ['changeStage', { ...stage, name: 'Форма' }],
      ['moveStageDue', { ...stage, due: DUE }],
    ] as const) {
      await take(app, [BORIS, `projects.${action}`, input]);
    }

    for (const [action, input] of [
      ['changeProject', { projectId, name: 'Касса', due: null }],
      ['moveStageDue', { ...stage, due: '2027-07-01' }],
    ] as const) {
      const res = await app[how]('projects', action, input, BORIS);
      expect([action, codeOf(res)]).toEqual([
        action,
        'PROJECT_REASON_REQUIRED',
      ]);
    }

    const { records } = expectOk(await app.history(projectId));
    const read: { kind: string; reason?: unknown }[] = JSON.parse(
      JSON.stringify(records.slice(2)),
    );
    expect(read.map(({ kind }) => kind)).toEqual([
      'changed',
      'stageChanged',
      'stageDueMoved',
    ]);
    expect(read.filter((record) => 'reason' in record)).toEqual([]);
    expect(expectOk(await app.project(projectId)).name).toBe('Витрина');
  });
});

describe('действия приложения', () => {
  it.each([
    ['живой сервис', onService],
    ['в памяти', inMemory],
  ])(
    '%s: зарегистрировать или закрыть компанию, назвать хозяина, сменить вид мимо «Проектов» и спросить открытые проекты нельзя',
    async (_, open) => {
      const { app } = await open();
      for (const [module, uc, input] of [
        ['polis', 'registerPolis', { name: 'Чужая' }],
        ['polis', 'setOwnerApp', { ownerApp: 'u7-dev' }],
        ['polis', 'closePolis', { polisId: testUuid('polis'), basis }],
        ['polis', 'setPolisKind', { kind: 'company', basis }],
        ['projects', 'listOpenProjects', {}],
      ] as const) {
        const res = await app.ask(module, uc, input, ANNA);
        expect(codeOf(res)).toBe('OPERATION_NOT_FOUND');
      }
    },
  );

  it('в памяти: другое приложение с тем же источником начинает с примера', async () => {
    const source = memorySource();
    const polisId = testUuid('polis');
    const [first, second] = [consumer(source), consumer(source)];

    const said = { polisId, name: 'Мастерская 2' };
    expectOk(await first.ask('polis', 'renamePolis', said, ANNA));

    expect(expectOk(await first.polis({ polisId })).name).toBe('Мастерская 2');
    expect(expectOk(await second.polis({ polisId })).name).toBe('Мастерская');
  });
});

function codeOf(res: { ok: boolean; error?: unknown }): string {
  return res.ok ? 'ok' : (res.error as DomainError).code;
}
