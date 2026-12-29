import { afterEach, describe, expect, it } from 'bun:test';
import type { DomainError, Result } from 'dmg-core';
import { expectErr, expectOk, testUuid, useTempDir } from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { consumer } from './consumer.fixture';
import { LiveService } from './live-service.fixture';

// Таблица повтора из `docs/guides/connect-repeat.md`: каждое действие дважды
// подряд, по сети и в памяти; и перенесённое глазами приложения.

const [ANNA, VERA, INNA, ERMEK] = [
  testUuid(1),
  testUuid(2),
  testUuid(3),
  testUuid(4),
];
const OWNER = 'open-school' as const;
const SCHOOL = testUuid('school');
const NAMES = {
  ...{ [ANNA]: 'Анна', [VERA]: 'Вера', [INNA]: 'Инна', [ERMEK]: 'Ермек' },
};

const dir = useTempDir('open-polis-repeat-');
let service: LiveService | undefined;
afterEach(async () => {
  await service?.down();
  service = undefined;
});

type App = ReturnType<typeof consumer>;
type Opened = { readonly app: App; readonly school: string };

const onService = async (): Promise<Opened> => {
  const people = Object.entries(NAMES).map(([uuid, name], at) =>
    person({ uuid, name, telegramId: 1 + at }),
  );
  service = new LiveService(dir().path, { people });
  const made = await service.act(ANNA, 'registerPolis', {
    ...{ name: 'Школа', leaderId: ANNA, basis: 'Пример', ownerApp: OWNER },
  });
  const { polisId: school } = made as { polisId: string };
  return { school, app: consumer({ url: service.url, app: OWNER }) };
};
const inMemory = async (): Promise<Opened> => {
  const companies = [
    {
      ...{ polisId: SCHOOL, name: 'Школа', ownerApp: OWNER },
      leader: { personId: ANNA, name: 'Анна' },
    },
    // Остальных знает сервис людей: в «Школе» их нет.
    {
      ...{ polisId: testUuid('bakery'), name: 'Пекарня' },
      leader: { personId: VERA, name: 'Вера' },
      members: [
        { personId: INNA, name: 'Инна', voice: false },
        { personId: ERMEK, name: 'Ермек', voice: false },
      ],
    },
  ];
  return { school: SCHOOL, app: consumer({ companies, app: OWNER }) };
};

/** Кто — `null`, приложение само, — что и чем ответят на повтор. */
type Step = readonly [string | null, path: string, input: object, code: string];
const send = async (app: App, [who, path, input]: Step) => {
  const [module = '', uc = ''] = path.split('.');
  const res =
    who === null
      ? app.alone(module, uc, input)
      : app.ask(module, uc, input, who);
  return (await res) as Result<unknown, DomainError>;
};

const codeOf = (res: Result<unknown, DomainError>) =>
  res.ok ? 'ok' : res.error.code;

const basis = 'Решили вместе';
const reason = 'Передумали';
const [TASK_1, TASK_2, TASK_3, TASK_4, TASK_5, TASK_6] = [
  ...[1, 2, 3, 4, 5, 6],
].map((n) => testUuid(`task-${n}`));
const [REPORT, MINE, WEEK] = [...(['report', 'mine', 'week'] as const)].map(
  (name) => testUuid(name),
);
const HALL = testUuid('hall');
const [TEAM, DEAL, GOAL, CREW, IDLE, SPARE, P1, P2] = [
  ...(['team', 'deal', 'goal', 'crew', 'idle', 'spare', 'p1', 'p2'] as const),
].map((name) => testUuid(name));

const steps = (school: string): Step[] => {
  const of = { polisId: TEAM };
  const inna = { ...of, personId: INNA, basis };
  const place = { parentId: school, kind: 'project', leaderId: VERA, basis };
  const team = { ...place, polisId: TEAM, name: 'Весна', ownerApp: OWNER };
  const work = { polisId: school, result: 'Есть' };
  const goal = { ...work, managerId: ANNA };
  const deal = { ...work, projectId: DEAL, name: 'Весна', ownPolisId: TEAM };
  const crew = { ...place, polisId: CREW, name: 'Сайт' };
  const report = { ...of, reportId: REPORT, day: '2025-12-30', text: 'Афиша' };
  const days = { from: '2025-12-22', to: '2025-12-28' };
  const week = { ...of, reportId: WEEK, ...days, text: 'Готовили афишу' };
  const add = { ...of, personId: INNA, periodId: P2, basis };
  return [
    [ANNA, 'polis.foundPolis', team, 'POLIS_ID_TAKEN'],
    [ANNA, 'projects.createProject', deal, 'PROJECT_ID_TAKEN'],
    [ANNA, 'polis.enterPolis', { ...of, basis }, 'POLIS_ORGANIZER_ALREADY'],
    [
      VERA,
      'polis.acceptMember',
      { ...inna, voice: false },
      'POLIS_ALREADY_MEMBER',
    ],
    [VERA, 'polis.grantVoice', inna, 'POLIS_VOICE_ALREADY'],
    [VERA, 'polis.addOrganizer', inna, 'POLIS_ORGANIZER_ALREADY'],
    [VERA, 'polis.changeLeader', inna, 'POLIS_LEADER_SAME'],
    [
      ANNA,
      'polis.changeLeader',
      { ...inna, personId: VERA },
      'POLIS_LEADER_SAME',
    ],
    [VERA, 'polis.removeOrganizer', inna, 'POLIS_ORGANIZER_ABSENT'],
    [VERA, 'polis.revokeVoice', inna, 'POLIS_VOICE_ABSENT'],
    [VERA, 'polis.excludeMember', inna, 'POLIS_NOT_MEMBER'],
    [VERA, 'polis.openEnrollment', of, 'POLIS_ENROLLMENT_OPEN'],
    [
      ERMEK,
      'polis.joinPolis',
      { ...of, periodId: P1 },
      'POLIS_PERIOD_ID_TAKEN',
    ],
    [
      ERMEK,
      'polis.leaveParticipation',
      { ...of, periodId: P1 },
      'POLIS_PERIOD_ENDED',
    ],
    [ERMEK, 'polis.joinPolis', of, 'POLIS_ALREADY_PARTICIPANT'],
    [ERMEK, 'polis.leaveParticipation', of, 'POLIS_NOT_PARTICIPANT'],
    [null, 'polis.addParticipant', add, 'POLIS_PERIOD_ID_TAKEN'],
    [null, 'polis.endParticipation', add, 'POLIS_PERIOD_ENDED'],
    [
      null,
      'polis.setOutcome',
      { ...inna, outcome: 'Прошла' },
      'POLIS_OUTCOME_SAME',
    ],
    [VERA, 'polis.closeEnrollment', of, 'POLIS_ENROLLMENT_CLOSED'],
    // Сняла себя — права повторить уже нет.
    [
      ANNA,
      'polis.removeOrganizer',
      { ...inna, personId: ANNA },
      'ACCESS_DENIED',
    ],
    [ANNA, 'polis.leavePolis', of, 'ACCESS_DENIED'],
    [
      ANNA,
      'projects.createProject',
      { ...goal, projectId: GOAL, name: 'Сайт' },
      'PROJECT_ID_TAKEN',
    ],
    [ANNA, 'polis.foundPolis', crew, 'POLIS_ID_TAKEN'],
    [
      ANNA,
      'projects.giveOwnPolis',
      { projectId: GOAL, ownPolisId: CREW, reason },
      'PROJECT_HAS_OWN_POLIS',
    ],
    [
      ANNA,
      'polis.enterPolis',
      { polisId: CREW, basis },
      'POLIS_ORGANIZER_ALREADY',
    ],
    [
      ANNA,
      'projects.changePolisKind',
      { polisId: CREW, kind: 'department', basis },
      'POLIS_KIND_SAME',
    ],
    [
      ANNA,
      'projects.changePolisKind',
      { polisId: CREW, kind: 'project', basis, result: 'Сдано' },
      'POLIS_KIND_SAME',
    ],
    ...(
      [
        ['completeTask', TASK_1, {}],
        ['declineTask', TASK_2, { reason }],
        ['cancelTask', TASK_3, { reason }],
      ] as const
    ).flatMap(([uc, taskId, said]): Step[] => [
      [
        VERA,
        'projects.createTask',
        { ...of, taskId, text: 'Снять зал', assigneeId: VERA },
        'TASK_ID_TAKEN',
      ],
      [VERA, `projects.${uc}`, { taskId, ...said }, 'TASK_CLOSED'],
    ]),
    [
      VERA,
      'projects.createProject',
      { ...of, projectId: HALL, name: 'Зал', result: 'Снят', managerId: VERA },
      'PROJECT_ID_TAKEN',
    ],
    [
      VERA,
      'projects.createTask',
      { ...of, taskId: TASK_4, text: 'Снять зал', assigneeId: VERA },
      'TASK_ID_TAKEN',
    ],
    [
      VERA,
      'projects.moveTask',
      { taskId: TASK_4, goalId: HALL },
      'TASK_NOTHING_CHANGED',
    ],
    [VERA, 'projects.completeTask', { taskId: TASK_4 }, 'TASK_CLOSED'],
    [
      VERA,
      'projects.createTask',
      { ...of, taskId: TASK_5, text: 'Афиша', assigneeId: VERA },
      'TASK_ID_TAKEN',
    ],
    [
      VERA,
      'projects.assignTask',
      { taskId: TASK_5, personIds: [VERA], reason },
      'TASK_NOTHING_CHANGED',
    ],
    [VERA, 'projects.takeTask', { taskId: TASK_5 }, 'TASK_TAKEN'],
    [
      VERA,
      'projects.changeTask',
      { taskId: TASK_5, text: 'Афиша весны' },
      'TASK_NOTHING_CHANGED',
    ],
    [
      VERA,
      'projects.completeTask',
      { taskId: TASK_5, words: 'Повесили' },
      'TASK_CLOSED',
    ],
    [
      VERA,
      'projects.sayTaskWords',
      { taskId: TASK_5, text: 'Повесили у входа' },
      'TASK_NOTHING_CHANGED',
    ],
    [
      VERA,
      'projects.sayTaskWords',
      { taskId: TASK_4, text: 'Сняли' },
      'TASK_NOTHING_CHANGED',
    ],
    // Отчёт повторяют спокойно: второй записи нет, отвечают `recorded: false`.
    [null, 'reports.recordAppReport', report, 'ok'],
    [
      null,
      'reports.reviseReport',
      { reportId: REPORT, text: 'Повесили обе' },
      'REPORT_NOTHING_CHANGED',
    ],
    [null, 'reports.recordAppWeek', week, 'ok'],
    [VERA, 'reports.writeReport', { ...report, reportId: MINE }, 'ok'],
    [VERA, 'reports.eraseReport', { reportId: MINE }, 'ok'],
    // Стёртое стирают ещё раз — успех, а не отказ.
    [VERA, 'projects.eraseTaskWords', { taskId: TASK_4 }, 'ok'],
    [
      VERA,
      'projects.moveProject',
      { projectId: HALL, current: true },
      'PROJECT_NOTHING_CHANGED',
    ],
    [
      VERA,
      'projects.stopProject',
      { projectId: HALL, reason },
      'PROJECT_CLOSED',
    ],
    [
      VERA,
      'projects.completeProject',
      { projectId: DEAL, words: 'Прошли' },
      'PROJECT_CLOSED',
    ],
    ...(
      [
        ['stopProject', IDLE, 'Лишнее'],
        ['cancelProject', SPARE, 'Ошибка'],
      ] as const
    ).flatMap(([uc, projectId, name]): Step[] => [
      [
        ANNA,
        'projects.createProject',
        { ...goal, projectId, name },
        'PROJECT_ID_TAKEN',
      ],
      [ANNA, `projects.${uc}`, { projectId, reason }, 'PROJECT_CLOSED'],
    ]),
    // В школе, а не в команде: id цели даёт сервер, и до закрытия команды её
    // отсюда не закрыть.
    [
      ANNA,
      'projects.createTask',
      { polisId: school, taskId: TASK_6, text: 'Набор', assigneeId: ANNA },
      'TASK_ID_TAKEN',
    ],
    [
      ANNA,
      'projects.turnIntoGoal',
      { taskId: TASK_6, result: 'Набран', managerId: ANNA },
      'TASK_CLOSED',
    ],
    // Полис уже закрыт, а повтор опоздал.
    [
      null,
      'polis.setOutcome',
      { ...inna, outcome: 'Прошла с отличием' },
      'POLIS_OUTCOME_SAME',
    ],
  ];
};

describe.each([
  ['живой сервис', onService],
  ['в памяти', inMemory],
] as const)('%s: повтор', (_, open) => {
  const count = async (app: App, ids: readonly string[]) => {
    let records = 0;
    for (const id of ids) {
      const res = await app.history(id);
      if (res.ok) records += res.value.records.length;
    }
    return records;
  };

  it('каждое действие дважды подряд — «уже так», второй записи нет', async () => {
    const { app, school } = await open();
    const ids = [
      ...[school, TEAM, CREW, DEAL, GOAL, IDLE, SPARE],
      ...[HALL, TASK_1, TASK_2, TASK_3, TASK_4, TASK_5, TASK_6],
    ] as string[];
    for (const step of steps(school)) {
      expectOk(await send(app, step));
      const before = await count(app, ids);
      const [, path, , code] = step;
      const again = codeOf(await send(app, step));
      expect([path, again]).toEqual([path, code]);
      expect([path, await count(app, ids)]).toEqual([path, before]);
    }
  });

  it('полис закрыт: свой id узнаётся, остальное — «закрыт»', async () => {
    const { app, school } = await open();
    const all = steps(school);
    for (const step of all) expectOk(await send(app, step));
    const expected = {
      ...{ 'polis.foundPolis': 'POLIS_ID_TAKEN' },
      ...{ 'projects.createProject': 'PROJECT_ID_TAKEN' },
      ...{ 'projects.moveProject': 'PROJECT_CLOSED' },
      ...{ 'projects.createTask': 'TASK_ID_TAKEN' },
      ...{ 'projects.moveTask': 'TASK_CLOSED' },
      ...{ 'projects.assignTask': 'TASK_CLOSED' },
      ...{ 'projects.takeTask': 'TASK_CLOSED' },
      ...{ 'projects.changeTask': 'TASK_CLOSED' },
      ...{ 'projects.completeTask': 'TASK_CLOSED' },
      ...{ 'projects.sayTaskWords': 'TASK_NOTHING_CHANGED' },
      ...{ 'projects.eraseTaskWords': 'ok' },
      ...{ 'reports.recordAppReport': 'REPORT_ID_TAKEN' },
      ...{ 'reports.reviseReport': 'REPORT_NOTHING_CHANGED' },
      ...{ 'reports.recordAppWeek': 'ok' },
      ...{ 'reports.writeReport': 'REPORT_ERASED' },
      ...{ 'reports.eraseReport': 'ok' },
      ...{ 'projects.declineTask': 'TASK_CLOSED' },
      ...{ 'projects.cancelTask': 'TASK_CLOSED' },
      ...{ 'polis.joinPolis': 'POLIS_PERIOD_ID_TAKEN' },
      ...{ 'polis.addParticipant': 'POLIS_PERIOD_ID_TAKEN' },
      ...{ 'polis.leaveParticipation': 'POLIS_PERIOD_ENDED' },
      ...{ 'polis.endParticipation': 'POLIS_PERIOD_ENDED' },
      ...{ 'polis.acceptMember': 'POLIS_CLOSED' },
      ...{ 'polis.grantVoice': 'POLIS_CLOSED' },
      ...{ 'polis.openEnrollment': 'POLIS_CLOSED' },
      ...{ 'polis.closeEnrollment': 'POLIS_CLOSED' },
    };
    const codes: Record<string, string | undefined> = {};
    for (const step of all) {
      const [, path, input] = step;
      const { polisId, ...about } = input as Record<string, string>;
      const aboutPolis = !about.projectId && !about.taskId && !about.reportId;
      // Прочее повтор в закрытом полисе меняет: войти, выйти, назвать итог можно.
      if (!(path in expected)) continue;
      if (aboutPolis && polisId !== TEAM) continue;
      codes[path] ??= codeOf(await send(app, step));
    }
    expect(codes).toEqual(expected);
  });
});

describe.each([
  ['живой сервис', onService],
  ['в памяти', inMemory],
] as const)('%s: подразделение становится проектом', (_, open) => {
  const result = 'Набор выпущен';
  const change = (polisId: string, more: object): Step => [
    ...([ANNA, 'projects.changePolisKind'] as const),
    ...([{ polisId, basis: 'так вернее', ...more }, ''] as const),
  ];

  it('ответ называет новое дело; без результата и с подразделением внутри — отказ', async () => {
    const { app, school } = await open();
    const [office, inner] = [testUuid('office'), testUuid('inner')];
    const found = { kind: 'department', leaderId: ANNA, basis: 'своё дело' };
    for (const place of [
      { polisId: office, parentId: school, name: 'Методисты' },
      { polisId: inner, parentId: office, name: 'Приём' },
    ]) {
      const input = { ...found, ...place };
      expectOk(await send(app, [ANNA, 'polis.foundPolis', input, '']));
    }

    const bare = await send(app, change(office, { kind: 'project' }));
    expect(codeOf(bare)).toBe('INPUT_VALIDATION');
    const blocked = await send(
      app,
      change(office, { kind: 'project', result }),
    );
    expect(blocked).toMatchObject({
      error: {
        code: 'POLIS_INSIDE_FORBIDDEN',
        payload: { polises: [{ polisId: inner, name: 'Приём' }] },
      },
    });

    const res = await send(app, change(inner, { kind: 'project', result }));
    const { projectId } = expectOk(res) as { projectId: string };
    const asked = { projectId };
    const deal = await send(app, [ANNA, 'projects.getProject', asked, '']);
    const own = { projectId, ownPolisId: inner, name: 'Приём', result };
    expect(expectOk(deal)).toMatchObject({ ...own, state: 'open' });

    const back = await send(app, change(inner, { kind: 'department' }));
    expect(expectOk(back)).toEqual({});
  });
});

describe.each([
  ['живой сервис', onService],
  ['в памяти', inMemory],
] as const)('%s: перенесённое', (_, open) => {
  const happened = { day: '2025-05-14', approximate: true, imported: true };

  it('приложение само, без причины: день и пометка — у участника и в истории', async () => {
    const { app, school } = await open();
    const about = { polisId: school, personId: ERMEK, periodId: P1, happened };
    for (const uc of ['addParticipant', 'endParticipation'] as const) {
      expectOk(await send(app, [null, `polis.${uc}`, about, '']));
    }

    const { records } = expectOk(await app.history(school));
    const [added, ended] = records.slice(-2);
    expect(added).toMatchObject({ kind: 'participantAdded', happened });
    expect(ended).toMatchObject({ kind: 'participationEnded', happened });
    expect(ended).toMatchObject({ app: OWNER });
    expect(ended).not.toHaveProperty('basis');
    const asked = { polisId: school };
    const list = expectOk(
      await send(app, [ANNA, 'polis.getParticipants', asked, '']),
    );
    expect(list).toMatchObject({
      participants: [{ periods: [{ came: { happened }, gone: { happened } }] }],
    });
  });

  it('чужое, раньше начала и без хозяина — отказ с кодом и содержанием', async () => {
    const { app, school } = await open();
    const about = { polisId: school, personId: ERMEK, periodId: P1, happened };
    expectOk(await send(app, [null, 'polis.addParticipant', about, '']));
    const early = { ...about, happened: { ...happened, day: '2025-05-13' } };
    const res = await send(app, [null, 'polis.endParticipation', early, '']);
    const payload = { notBefore: '2025-05-14' };
    const error = { code: 'POLIS_PERIOD_DAY_EARLY', payload };
    expect(res).toMatchObject({ ok: false, error });

    const crew = { ...{ polisId: CREW, parentId: school, kind: 'project' } };
    const founded = { ...crew, name: 'Без хозяина', leaderId: ANNA, basis };
    expectOk(await send(app, [ANNA, 'polis.foundPolis', founded, '']));
    const free = { ...about, polisId: CREW };
    const absent = await send(app, [ANNA, 'polis.addParticipant', free, '']);
    expectErr(absent, 'POLIS_OWNER_APP_ABSENT');
  });
});
