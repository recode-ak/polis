import { beforeEach, describe, expect, it } from 'bun:test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { HistoryModuleDef } from '@polis/domain/history/contract';
import {
  PolisModuleDef,
  RegisterPolisUcDef,
} from '@polis/domain/polis/contract';
import { ProjectsModuleDef } from '@polis/domain/projects/contract';
import { type Identified, SystemCaller, UserCaller } from 'dmg-core';
import { type EventBus, Trace } from 'dmg-core/app';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from './app';

// Файл событий через всё приложение: действие, запись на диск, шина. Что в
// событии каждого вида, держат тесты агрегатов.

const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
const OLEG = testUuid('oleg');
const T0 = Date.UTC(2027, 0, 11);

const dir = useTempDir('app-events-');
const people = [LEADER, VERA, OLEG].map((uuid, i) =>
  person({ uuid, name: `Человек ${i}`, telegramId: 1001 + i }),
);

const file = () => dir().file('events.json');

type Row = { readonly event: string; readonly [field: string]: unknown };

const rows = (): Row[] =>
  existsSync(file()) ? JSON.parse(readFileSync(file(), 'utf8')) : [];

/** Номер запроса у каждого действия свой: повтор того же — не действие. */
let asked = 0;
const cli = () => {
  asked += 1;
  const channel = { name: 'cli' };
  return Trace.fromRequest({ requestId: `r-${asked}`, channel });
};

let app: App;
const open = (bus: EventBus = new AwaitingBus()) =>
  new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus, logger: new MemoryLogger(), clock: () => T0 },
  );
beforeEach(() => {
  app = open();
});

const run = (
  module: { readonly name: string },
  uc: string,
  input: object,
  by = LEADER,
) =>
  app.dispatchByName(
    module.name,
    { uc, input },
    new UserCaller({ uuid: by }),
    cli(),
  );

type Step = readonly [uc: string, input: object, events: string[]];

const basis = 'так решили';
const vera = { personId: VERA, basis };
const oleg = { personId: OLEG, basis };

/** Все действия «Полиса» после регистрации: у каждого — его события. */
const POLIS_STEPS: readonly Step[] = [
  ['renamePolis', { name: 'u7' }, ['renamed']],
  ['describePolis', { description: 'Приложения' }, ['described']],
  ['setVoicePath', { text: 'Сдать стадию.' }, ['voicePath']],
  ['acceptMember', { ...vera, voice: false }, ['accepted']],
  ['acceptMember', { ...oleg, voice: true }, ['accepted']],
  ['grantVoice', vera, ['voiceGranted']],
  ['addOrganizer', vera, ['organizerAdded']],
  ['addOrganizer', oleg, ['organizerAdded']],
  ['removeOrganizer', oleg, ['organizerRemoved']],
  ['revokeVoice', oleg, ['voiceRevoked']],
  ['changeLeader', vera, ['leaderChanged']],
  ['setOwnerApp', { ownerApp: 'u7-dev', basis }, ['ownerAppSet']],
  ['excludeMember', oleg, ['excluded']],
  ['correctBasis', { record: 6, basis: 'ведёт стадию' }, ['wordsCorrected']],
  ['openEnrollment', {}, ['enrollmentOpened']],
  ['closeEnrollment', {}, ['enrollmentClosed']],
  ['openEnrollment', {}, ['enrollmentOpened']],
  ['addParticipant', oleg, ['participantAdded']],
  ['endParticipation', oleg, ['participationEnded']],
  ['setOutcome', { ...oleg, outcome: 'Прошёл' }, ['outcomeSet']],
  ['leavePolis', {}, ['left']],
  ['joinPolis', {}, ['participantJoined']],
  ['leaveParticipation', {}, ['participantLeft']],
];

const reason = 'ждём тексты';
const plan = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };
const part = (name: string) => ({ ...plan, name });
const sent = { stage: 1, ready: 'Текст', where: 'docs' };

/** Все действия «Проектов» после заведения: у каждого — его события. */
const PROJECT_STEPS: readonly Step[] = [
  ['changeProject', { name: 'Портал' }, ['changed']],
  ['assignManager', { managerId: VERA, reason }, ['managerAssigned']],
  ['assignAcceptor', { acceptorId: LEADER, reason }, ['acceptorAssigned']],
  ['addStage', plan, ['stageAdded']],
  ['addStage', part('Показ'), ['stageAdded']],
  ['changeStage', { stage: 1, name: 'Суть' }, ['stageChanged']],
  ['moveStageDue', { stage: 1, due: '2027-02-15' }, ['stageDueMoved']],
  [
    'splitStage',
    { stage: 2, parts: [part('Макет'), part('Запуск')], reason },
    ['stageSplit', 'stageAdded', 'stageAdded'],
  ],
  ['removeStage', { stage: 3, reason }, ['stageRemoved']],
  ['removeStage', { stage: 4, reason }, ['stageRemoved']],
  ['startStage', { stage: 1 }, ['stageStarted']],
  ['submitStage', sent, ['stageSubmitted']],
  ['returnStage', { stage: 1, words: 'Нет цен' }, ['stageReturned']],
  ['submitStage', sent, ['stageSubmitted']],
  ['acceptStage', { stage: 1, words: 'Да', basis: 'own' }, ['stageAccepted']],
  ['completeProject', {}, ['completed']],
  [
    'correctWords',
    { record: 3, field: 'reason', text: 'ждём тексты и цены' },
    ['wordsCorrected'],
  ],
];

const register = async (input: object = {}) => {
  const res = await run(PolisModuleDef, 'registerPolis', {
    ...{ name: 'u7-dev', leaderId: LEADER, basis: 'так решили' },
    ...input,
  });
  return (expectOk(res) as { polisId: string }).polisId;
};

const start = async (polisId: string, name = 'open-polis') => {
  const said = { polisId, name, result: 'Работает', managerId: LEADER };
  const res = await run(ProjectsModuleDef, 'createProject', said);
  return (expectOk(res) as { projectId: string }).projectId;
};

/** Какие события добавило действие. */
const added = async (act: () => Promise<unknown>) => {
  const before = rows().length;
  await act();
  return rows()
    .slice(before)
    .map(({ event }) => event);
};

const actionsOf = (module: typeof PolisModuleDef | typeof ProjectsModuleDef) =>
  module.useCases.filter(({ type }) => type === 'command').map((uc) => uc.name);

describe('App: файл событий', () => {
  it('каждое действие «Полиса» кладёт ровно свои события', async () => {
    const heads = ['registered', 'described'];
    let polisId = '';
    const first = await added(async () => {
      polisId = await register({ description: 'Мастерская' });
    });
    expect(first).toEqual(heads.map((name) => `polis.polis.${name}`));

    for (const [uc, input, events] of POLIS_STEPS) {
      const names = await added(async () =>
        expectOk(await run(PolisModuleDef, uc, { polisId, ...input })),
      );
      expect([uc, names]).toEqual([
        uc,
        events.map((name) => `polis.polis.${name}`),
      ]);
    }

    // Заводит организатор — после ухода Нурболата это Вера.
    let school = '';
    const inside = await added(async () => {
      const made = expectOk(
        await run(
          PolisModuleDef,
          'foundPolis',
          {
            ...{ parentId: polisId, kind: 'project', name: 'Школа', basis },
            ...{ leaderId: LEADER, organizerIds: [OLEG], description: 'Курсы' },
          },
          VERA,
        ),
      );
      school = (made as { polisId: string }).polisId;
    });
    expect(inside).toEqual(
      ['registered', 'described', 'accepted', 'organizerAdded'].map(
        (name) => `polis.polis.${name}`,
      ),
    );

    const entry = { polisId: school, basis };
    const entered = await added(async () =>
      expectOk(await run(PolisModuleDef, 'enterPolis', entry, VERA)),
    );
    expect(entered).toEqual(['polis.polis.entered']);

    // Две последние зовут «Проекты»: их записи — в тестах закрытия и вида.
    const apart = [
      ...['registerPolis', 'foundPolis', 'enterPolis'],
      ...['closePolis', 'setPolisKind'],
    ];
    const tried = new Set([...apart, ...POLIS_STEPS.map(([uc]) => uc)]);
    expect(tried).toEqual(new Set(actionsOf(PolisModuleDef)));
  });

  it('каждое действие «Проектов» кладёт ровно свои события', async () => {
    const polisId = await register();
    const member = { polisId, ...vera, voice: true };
    expectOk(await run(PolisModuleDef, 'acceptMember', member));
    let projectId = '';
    const first = await added(async () => {
      projectId = await start(polisId);
    });
    expect(first).toEqual(['projects.project.created']);

    for (const [uc, input, events] of PROJECT_STEPS) {
      const names = await added(async () =>
        expectOk(await run(ProjectsModuleDef, uc, { projectId, ...input })),
      );
      expect([uc, names]).toEqual([
        uc,
        events.map((name) => `projects.project.${name}`),
      ]);
    }

    // Выполненный не передать и не остановить: для этого — другой проект.
    const other = await start(polisId, 'Касса');
    const next = await register({ name: 'gis-expert' });
    const moved = { projectId: other, polisId: next, reason };
    const transferred = await added(async () =>
      expectOk(await run(ProjectsModuleDef, 'transferProject', moved)),
    );
    expect(transferred).toEqual(['projects.project.changed']);
    const stopped = await added(() =>
      run(ProjectsModuleDef, 'stopProject', { projectId: other, reason }),
    );
    expect(stopped).toEqual(['projects.project.stopped']);

    const twin = { projectId: await start(polisId, 'Дубль'), reason };
    const cancelled = await added(async () =>
      expectOk(await run(ProjectsModuleDef, 'cancelProject', twin)),
    );
    expect(cancelled).toEqual(['projects.project.stopped']);

    const team = {
      ...{ parentId: polisId, kind: 'project', name: 'Команда', basis },
      ...{ leaderId: VERA, polisId: testUuid('team') },
    };
    expectOk(await run(PolisModuleDef, 'foundPolis', team));
    const grown = { projectId: await start(polisId, 'Рост'), reason };
    const own = { ...grown, ownPolisId: team.polisId };
    const given = await added(async () =>
      expectOk(await run(ProjectsModuleDef, 'giveOwnPolis', own)),
    );
    expect(given).toEqual(['projects.project.ownPolisGiven']);

    const above = { polisId: team.polisId, basis };
    expectOk(await run(PolisModuleDef, 'enterPolis', above));
    const changed = { ...above, kind: 'department' };
    const turned = await added(async () =>
      expectOk(await run(ProjectsModuleDef, 'changePolisKind', changed)),
    );
    expect(turned).toEqual([
      'polis.polis.kindChanged',
      'projects.project.stopped',
    ]);
    const back = { ...above, kind: 'project', result: 'Сдано' };
    const again = await added(async () =>
      expectOk(await run(ProjectsModuleDef, 'changePolisKind', back)),
    );
    expect(again).toEqual([
      'polis.polis.kindChanged',
      'projects.project.created',
    ]);

    const tasks = [
      ...['createTask', 'moveTask', 'changeTask', 'assignTask', 'takeTask'],
      ...['completeTask', 'declineTask', 'cancelTask', 'turnIntoGoal'],
      ...['sayTaskWords', 'eraseTaskWords'],
    ];
    const closings = [
      ['completeTask', {}, 'completed'],
      ['declineTask', { reason }, 'declined'],
      ['cancelTask', { reason }, 'cancelled'],
    ] as const;
    for (const [uc, said, event] of closings) {
      const taskId = testUuid(uc);
      const content = { polisId, text: 'Позвонить', assigneeId: LEADER };
      const names = await added(async () => {
        const task = { taskId, ...content };
        expectOk(await run(ProjectsModuleDef, 'createTask', task));
        expectOk(await run(ProjectsModuleDef, uc, { taskId, ...said }));
      });
      expect(names).toEqual(
        ['created', event].map((name) => `projects.task.${name}`),
      );
    }

    // Слова о сделанном в файл событий не идут: оттуда их было бы не стереть.
    const done = { taskId: testUuid('completeTask') };
    const silent = await added(async () => {
      const told = { ...done, text: 'Позвонил' };
      expectOk(await run(ProjectsModuleDef, 'sayTaskWords', told));
      expectOk(await run(ProjectsModuleDef, 'eraseTaskWords', done));
    });
    expect(silent).toEqual([]);

    const goalId = await start(polisId, 'Сайт');
    const errand = { taskId: testUuid('moved'), polisId, goalId };
    const said = { ...errand, text: 'Позвонить', assigneeId: LEADER };
    expectOk(await run(ProjectsModuleDef, 'createTask', said));
    const loose = { taskId: errand.taskId, goalId: null };
    const shifted = await added(async () =>
      expectOk(await run(ProjectsModuleDef, 'moveTask', loose)),
    );
    expect(shifted).toEqual(['projects.task.moved']);
    const { taskId } = errand;
    const people = [
      ['changeTask', { text: 'Написать' }, 'changed'],
      ['assignTask', { personIds: [LEADER], reason }, 'assigned'],
      ['takeTask', {}, 'taken'],
    ] as const;
    for (const [uc, said, event] of people) {
      const names = await added(async () =>
        expectOk(await run(ProjectsModuleDef, uc, { taskId, ...said })),
      );
      expect(names).toEqual([`projects.task.${event}`]);
    }

    const place = { projectId: goalId, current: true };
    const placed = await added(async () =>
      expectOk(await run(ProjectsModuleDef, 'moveProject', place)),
    );
    expect(placed).toEqual(['projects.project.changed']);
    const goal = { taskId, result: 'Отвечено', managerId: LEADER };
    const became = await added(async () =>
      expectOk(await run(ProjectsModuleDef, 'turnIntoGoal', goal)),
    );
    expect(became).toEqual([
      'projects.task.became',
      'projects.project.created',
    ]);

    const inside = { projectId: testUuid('inside') };
    const verdict = { ...inside, words: 'Да', basis: 'own' };
    const handed = { ...inside, ready: 'Макет', where: 'figma' };
    const nested = [
      ['addGoal', { ...inside, goalId, name: 'Меню', result: 'Есть' }],
      ['startGoal', inside],
      ['submitGoal', handed],
      ['returnGoal', verdict],
      ['submitGoal', handed],
      ['acceptGoal', verdict],
    ] as const;
    const steps = await added(async () => {
      for (const [uc, input] of nested) {
        expectOk(await run(ProjectsModuleDef, uc, input));
      }
    });
    expect(steps).toEqual(
      [
        ...['created', 'goalStarted', 'goalSubmitted'],
        ...['goalReturned', 'goalSubmitted', 'completed'],
      ].map((name) => `projects.project.${name}`),
    );

    // Задачи приложений: зовёт их оно само, а событие ложится в тот же файл.
    const owned = await register({ name: 'Поток', ownerApp: 'open-school' });
    const about = { refs: {}, text: 'Заявка', personIds: [VERA] };
    const request = { ...about, key: 'k1', polisId: owned };
    const kind = 'joinRequest';
    // Временно, 270: с ним ложится и сама цель.
    const day = '2026-05-04';
    const lesson = { key: 'l1', text: 'Урок', from: day, to: day };
    const whose = { projectId: testUuid('past'), polisId: owned };
    const past = {
      ...{ ...whose, name: 'Сайт', result: 'Есть', managerId: LEADER },
      ...{ personId: VERA, day, kind },
      lessons: [{ ...lesson, outcome: 'done' }],
    };
    const byApp = [
      ['openAppTask', { kind, ...request }, ['appOpened']],
      ['openAppTask', { kind, ...request, text: 'Другая' }, ['appChanged']],
      ['closeAppTask', { kind, key: 'k1', outcome: 'done' }, ['appClosed']],
      ['syncAppTasks', { kind, items: [request] }, ['appOpened']],
      ['syncAppTasks', { kind, items: [] }, ['appClosed']],
      ['importGoal', past, ['appOpened', 'appClosed']],
    ] as const;
    const from = { module: 'lessons', kind: 'job', name: 'sync' } as const;
    for (const [uc, input, events] of byApp) {
      const names = await added(async () => {
        const trace = Trace.fromRequest({
          ...{ requestId: `app-${uc}`, channel: { name: 'open-school' } },
        });
        const { name } = ProjectsModuleDef;
        const nobody = new SystemCaller<Identified>(from);
        expectOk(await app.dispatchByName(name, { uc, input }, nobody, trace));
      });
      const made = uc === 'importGoal' ? ['projects.project.created'] : [];
      expect(names).toEqual([
        ...events.map((event) => `projects.task.${event}`),
        ...made,
      ]);
    }

    const ends = ['stopProject', 'cancelProject'];
    const moves = [
      ...['moveProject', 'transferProject'],
      ...['giveOwnPolis', 'changePolisKind'],
    ];
    const apart = [
      ...['createProject', ...moves, ...ends, ...tasks],
      ...byApp.map(([uc]) => uc),
      ...nested.map(([uc]) => uc),
    ];
    const tried = new Set([...apart, ...PROJECT_STEPS.map(([uc]) => uc)]);
    expect(tried).toEqual(new Set(actionsOf(ProjectsModuleDef)));
  });

  it('строки — по порядку действий: чьё событие, какое и что в нём', async () => {
    const polisId = await register();
    const projectId = await start(polisId);
    expectOk(await run(PolisModuleDef, 'renamePolis', { polisId, name: 'u7' }));

    const uuid = expect.any(String);
    const by = LEADER;
    expect(rows()).toEqual([
      {
        uuid,
        objectId: polisId,
        event: 'polis.polis.registered',
        ...{ no: 1, at: T0, by, name: 'u7-dev', personId: LEADER, basis },
      },
      {
        uuid,
        objectId: projectId,
        event: 'projects.project.created',
        ...{ no: 1, at: T0, by, name: 'open-polis' },
        ...{ result: 'Работает', managerId: LEADER },
      },
      {
        uuid,
        objectId: polisId,
        event: 'polis.polis.renamed',
        ...{ no: 2, at: T0, by, name: 'u7', was: { name: 'u7-dev' } },
      },
    ]);
    expect(new Set(rows().map((row) => row.uuid)).size).toBe(3);
  });

  it('отказ — по праву или самого объекта — файла не меняет', async () => {
    const polisId = await register();
    const before = readFileSync(file(), 'utf8');
    const rename = (name: string, by: string) =>
      run(PolisModuleDef, 'renamePolis', { polisId, name }, by);

    expectErr(await rename('u7', VERA), 'ACCESS_DENIED');
    expectErr(await rename('u7-dev', LEADER), 'POLIS_NAME_SAME');

    expect(readFileSync(file(), 'utf8')).toBe(before);
  });

  it('запись от имени приложения, положенная руками: история её отдаёт, слова её человеку не исправить', async () => {
    const polisId = await register();
    const projectId = await start(polisId);
    const app = 'open-school';
    const why = '30 дней без занятий';
    const head = { uuid: testUuid('row'), no: 2, at: T0, app };
    const excluded = { personId: VERA, basis: why };
    const byHand = [
      ...rows(),
      {
        ...head,
        objectId: polisId,
        event: 'polis.polis.excluded',
        ...excluded,
      },
      {
        ...{ ...head, objectId: projectId, event: 'projects.project.stopped' },
        reason: why,
      },
    ];
    writeFileSync(file(), JSON.stringify(byHand));
    /** Последняя запись — и вся история, и отбор по названному в ней. */
    const last = async (input: object) => {
      const res = await run(HistoryModuleDef, 'getHistory', input);
      const { records } = expectOk(res) as { records: object[] };
      return JSON.parse(JSON.stringify(records.at(-1)));
    };

    const said = { no: 2, at: T0, app };
    const words = { text: why, at: T0 };
    const person = { personId: VERA, name: 'Человек 1' };
    const shown = { kind: 'excluded', ...said, person, basis: words };
    expect(await last({ objectId: polisId })).toEqual(shown);
    expect(await last({ objectId: polisId, personId: VERA })).toEqual(shown);
    expect(await last({ objectId: projectId })).toEqual({
      ...{ kind: 'stopped', ...said, reason: words },
    });

    const before = readFileSync(file(), 'utf8');
    const basis = { polisId, record: 2, basis: 'иначе' };
    const reason = { projectId, record: 2, field: 'reason', text: 'иначе' };
    for (const res of [
      await run(PolisModuleDef, 'correctBasis', basis),
      await run(ProjectsModuleDef, 'correctWords', reason),
    ]) {
      expectErr(res, 'ACCESS_DENIED');
    }
    expect(readFileSync(file(), 'utf8')).toBe(before);
  });

  it('событие дошло до шины — в файле оно уже есть', async () => {
    const bus = new AwaitingBus();
    const stored: boolean[] = [];
    const [registered] = RegisterPolisUcDef.emits;
    bus.subscribe(registered, async ({ eventId }) => {
      stored.push(rows().some(({ uuid }) => uuid === eventId));
    });
    app = open(bus);

    await register();
    await bus.delivered();

    expect(stored).toEqual([true]);
  });
});
