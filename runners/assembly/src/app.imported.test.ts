import { beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { ProjectJsonRepo } from '@polis/be-projects';
import {
  type Caller,
  type Identified,
  SystemCaller,
  Trace,
  UserCaller,
} from 'dmg-core';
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

// Школа переносит прошлые потоки и повторяет отправленное: приложение целиком,
// данные на диске. Каждый шаг — новое приложение, как новый процесс.

const dir = useTempDir('app-imported-');
const OWNER = 'open-school';
/** Внесли 10 января 2027. */
const NOW = Date.UTC(2027, 0, 10, 9);
const [LEADER, MENTOR, ERMEK, SAULE, INNA] = [
  testUuid('nurbolat'),
  testUuid('mentor'),
  testUuid('ermek'),
  testUuid('saule'),
  testUuid('inna'),
];
const NAMES = {
  ...{ [LEADER]: 'Нурболат', [MENTOR]: 'Бахыт', [ERMEK]: 'Ермек' },
  ...{ [SAULE]: 'Сауле', [INNA]: 'Инна' },
};
const people = Object.entries(NAMES).map(([uuid, name], at) =>
  person({ uuid, name, telegramId: 1001 + at }),
);
const shown = (personId: string) => ({ personId, name: NAMES[personId] });
/** Перенос идёт заданием школы: человека за ним нет. */
const nobody = new SystemCaller<Identified>({
  ...{ module: 'lessons', kind: 'job', name: 'import' },
});

type Who = string | typeof nobody;
const send = (who: Who, path: string, input: object) => {
  const [module = '', uc = ''] = path.split('.');
  const caller: Caller<Identified> =
    typeof who === 'string' ? new UserCaller({ uuid: who }) : who;
  return new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => NOW },
  ).dispatchByName(
    module,
    { uc, input },
    caller,
    Trace.fromRequest({
      ...{ requestId: crypto.randomUUID(), channel: { name: OWNER } },
    }),
  );
};
const act = async <T = object>(who: Who, path: string, input: object) =>
  expectOk(await send(who, path, input)) as T;
const codeOf = (res: { ok: boolean; error?: { code: string } }) =>
  res.ok ? 'ok' : res.error?.code;
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
const read = async (path: string, input: object) =>
  plain(await act(LEADER, path, input));
const history = async (objectId: string) =>
  (await read('history.getHistory', { objectId })).records;
const files = () =>
  Promise.all(
    ['polis.polis.json', 'projects.project.json', 'events.json'].map(
      async (name) => {
        const file = Bun.file(dir().file(name));
        return (await file.exists()) ? file.text() : '';
      },
    ),
  );

/** Шаг и чем ответит на него же ещё раз. */
type Step = readonly [Who, path: string, input: object, again: string];

const why = 'так решили';
const [TEAM, DEAL] = [testUuid('поток-2025'), testUuid('дело-2025')];
let school: string;
beforeEach(async () => {
  const made = { name: 'U7 School', leaderId: LEADER, ownerApp: OWNER };
  const input = { ...made, basis: 'учим' };
  ({ polisId: school } = await act(LEADER, 'polis.registerPolis', input));
});

const place = () => ({
  ...{ polisId: TEAM, parentId: school, kind: 'project', name: 'Весна 2025' },
  ...{ leaderId: MENTOR, organizerIds: [LEADER], ownerApp: OWNER, basis: why },
});
const deal = () => ({
  ...{ projectId: DEAL, polisId: school, ownPolisId: TEAM },
  ...{ name: 'Весна 2025', result: 'Прошли курс' },
});

describe('App: прошлый поток перенесён', () => {
  const began = { day: '2025-03-01', imported: true };
  const ended = { day: '2025-05-14', imported: true };
  const about = { ...ended, approximate: true };
  const [P1, P2, P3] = [testUuid('p1'), testUuid('p2'), testUuid('p3')];
  const words = 'Прошли пять уроков';

  const steps = (): Step[] => {
    const ermek = { polisId: TEAM, personId: ERMEK };
    const saule = { polisId: TEAM, personId: SAULE };
    const back = { day: '2025-04-01', imported: true };
    return [
      [
        LEADER,
        'polis.foundPolis',
        { ...place(), happened: began },
        'POLIS_ID_TAKEN',
      ],
      [
        LEADER,
        'projects.createProject',
        { ...deal(), happened: began },
        'PROJECT_ID_TAKEN',
      ],
      // Сауле прошла весь курс, Ермек уходил и вернулся в тот же день.
      ...[
        [saule, P1, began, ended],
        [ermek, P2, began, back],
        [ermek, P3, back, about],
      ].flatMap(([who, periodId, came, gone]): Step[] => {
        const period = { ...(who as object), periodId };
        return [
          [
            nobody,
            'polis.addParticipant',
            { ...period, happened: came },
            'POLIS_PERIOD_ID_TAKEN',
          ],
          [
            nobody,
            'polis.endParticipation',
            { ...period, happened: gone },
            'POLIS_PERIOD_ENDED',
          ],
        ];
      }),
      [
        nobody,
        'polis.setOutcome',
        { ...ermek, outcome: 'Не закончил', happened: about },
        'POLIS_OUTCOME_SAME',
      ],
      [
        LEADER,
        'projects.completeProject',
        { projectId: DEAL, words, happened: ended },
        'PROJECT_CLOSED',
      ],
    ];
  };

  it('видно, что перенесено, когда было и кто перенёс; второй раз — ни одной записи', async () => {
    const answers: unknown[] = [];
    for (const [who, path, input] of steps()) {
      answers.push(await act(who, path, input));
    }

    // Люди перешли в школу, давно ушедший ментор тоже — с голосом.
    expect(answers.at(-1)).toEqual({
      moved: [{ personId: MENTOR, voice: true }],
    });
    const parent = await read('polis.getPolis', { polisId: school });
    expect(parent.members).toMatchObject([
      { person: shown(LEADER) },
      { person: shown(MENTOR), voice: true, since: NOW },
    ]);
    expect((await history(school)).at(-1)).not.toHaveProperty('happened');

    const team = await read('polis.getPolis', { polisId: TEAM });
    const basis = 'Проект «Весна 2025» выполнен';
    expect(team).toMatchObject({ since: NOW, happened: began });
    expect(team.closed).toEqual({ at: NOW, basis, happened: ended });
    const project = await read('projects.getProject', { projectId: DEAL });
    expect(project).toMatchObject({
      ...{ since: NOW, happened: began, state: 'completed' },
      closed: { at: NOW, by: shown(LEADER), happened: ended },
    });

    const asked = { polisId: TEAM };
    const { participants } = await read('polis.getParticipants', asked);
    const [saule, ermek] = participants;
    const step = (how: string, happened: object) => ({
      ...{ at: NOW, how, happened },
    });
    expect(saule.periods).toEqual([
      {
        periodId: P1,
        came: step('added', began),
        gone: step('ended', ended),
      },
    ]);
    expect(ermek).toEqual({
      person: shown(ERMEK),
      periods: [
        {
          periodId: P2,
          came: step('added', began),
          gone: step('ended', { day: '2025-04-01', imported: true }),
        },
        {
          periodId: P3,
          came: step('added', { day: '2025-04-01', imported: true }),
          gone: step('ended', about),
        },
      ],
      outcome: { text: 'Не закончил', at: NOW, app: OWNER, happened: about },
    });

    // «Ушёл около 14 мая 2025, перенесено 10 января 2027, автора и причины нет».
    const records = await history(TEAM);
    const [left] = records.filter(
      (it: { periodId?: string; kind: string }) =>
        it.kind === 'participationEnded' && it.periodId === P3,
    );
    expect(left).toEqual({
      ...{ kind: 'participationEnded', no: left.no, at: NOW, app: OWNER },
      ...{ person: shown(ERMEK), periodId: P3, happened: about },
    });
    expect(records.at(-1)).toMatchObject({
      ...{ kind: 'closed', by: shown(LEADER), happened: ended },
    });
    const numbers = records.map(({ no }: { no: number }) => no);
    expect(numbers).toEqual(numbers.map((_: number, at: number) => at + 1));

    const before = await files();
    for (const [who, path, input, again] of steps()) {
      const code = codeOf(await send(who, path, input));
      expect([path, code]).toEqual([path, again]);
    }
    expect(await files()).toEqual(before);
  });

  it('закрытие оборвалось после полиса — повтор дозакрывает, день у обоих один', async () => {
    await act(LEADER, 'polis.foundPolis', { ...place(), happened: began });
    const made = { ...deal(), happened: began };
    await act(LEADER, 'projects.createProject', made);
    const save = spyOn(ProjectJsonRepo.prototype, 'save');
    save.mockRejectedValueOnce(new Error('диск'));
    const input = { projectId: DEAL, words, happened: ended };
    const close = () => send(LEADER, 'projects.completeProject', input);
    expectErr(await close(), 'SERVER_INTERNAL');
    save.mockRestore();
    const cut = await read('polis.getPolis', { polisId: TEAM });
    expect(cut.closed).toMatchObject({ happened: ended });

    expectOk(await close());

    const team = await read('polis.getPolis', { polisId: TEAM });
    expect(team.closed).toEqual(cut.closed);
    const project = await read('projects.getProject', { projectId: DEAL });
    expect(project.closed).toMatchObject({ happened: ended });
  });

  it('опоздавший уход: оба дня видны, «перенесено» нет', async () => {
    await act(LEADER, 'polis.foundPolis', place());
    const ermek = { polisId: TEAM, personId: ERMEK, periodId: P1 };
    const came = { day: '2027-01-02' };
    await act(MENTOR, 'polis.addParticipant', { ...ermek, happened: came });
    const leave = { polisId: TEAM, periodId: P1, basis: 'Переезд' };
    const happened = { day: '2027-01-09' };
    const input = { ...leave, happened };
    await act(ERMEK, 'polis.leaveParticipation', input);

    const last = (await history(TEAM)).at(-1);
    expect(last).toMatchObject({ kind: 'participantLeft', at: NOW });
    expect(last.happened).toEqual(happened);
  });
});

describe('App: повтор', () => {
  const [P1, P2] = [testUuid('p1'), testUuid('p2')];
  const [GOAL, CREW] = [testUuid('цель'), testUuid('команда')];
  const [IDLE, SPARE] = [testUuid('лишнее'), testUuid('ошибка')];
  const inna = { polisId: TEAM, personId: INNA };
  const saule = { polisId: TEAM, personId: SAULE };
  const of = { polisId: TEAM };
  const reason = 'Передумали';
  const cause = { basis: why };
  const goal = (projectId: string, name: string) => ({
    ...{ projectId, polisId: school, name, result: 'Есть', managerId: LEADER },
  });

  /** Все действия критерия 12: на открытом полисе. */
  const open = (): Step[] => [
    [LEADER, 'polis.foundPolis', place(), 'POLIS_ID_TAKEN'],
    [LEADER, 'projects.createProject', deal(), 'PROJECT_ID_TAKEN'],
    [
      MENTOR,
      'polis.acceptMember',
      { ...inna, voice: false, ...cause },
      'POLIS_ALREADY_MEMBER',
    ],
    [MENTOR, 'polis.grantVoice', { ...inna, ...cause }, 'POLIS_VOICE_ALREADY'],
    [MENTOR, 'polis.revokeVoice', { ...inna, ...cause }, 'POLIS_VOICE_ABSENT'],
    [MENTOR, 'polis.excludeMember', { ...inna, ...cause }, 'POLIS_NOT_MEMBER'],
    [
      MENTOR,
      'polis.acceptMember',
      { ...inna, voice: true, ...cause },
      'POLIS_ALREADY_MEMBER',
    ],
    [
      MENTOR,
      'polis.addOrganizer',
      { ...inna, ...cause },
      'POLIS_ORGANIZER_ALREADY',
    ],
    [MENTOR, 'polis.changeLeader', { ...inna, ...cause }, 'POLIS_LEADER_SAME'],
    [
      INNA,
      'polis.changeLeader',
      { ...of, personId: MENTOR, ...cause },
      'POLIS_LEADER_SAME',
    ],
    [
      MENTOR,
      'polis.removeOrganizer',
      { ...inna, ...cause },
      'POLIS_ORGANIZER_ABSENT',
    ],
    [MENTOR, 'polis.openEnrollment', of, 'POLIS_ENROLLMENT_OPEN'],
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
    [
      MENTOR,
      'polis.addParticipant',
      { ...saule, periodId: P2 },
      'POLIS_PERIOD_ID_TAKEN',
    ],
    [
      MENTOR,
      'polis.endParticipation',
      { ...saule, periodId: P2, ...cause },
      'POLIS_PERIOD_ENDED',
    ],
    [
      MENTOR,
      'polis.setOutcome',
      { ...saule, outcome: 'Прошла' },
      'POLIS_OUTCOME_SAME',
    ],
    [MENTOR, 'polis.closeEnrollment', of, 'POLIS_ENROLLMENT_CLOSED'],
    [LEADER, 'projects.createProject', goal(GOAL, 'Сайт'), 'PROJECT_ID_TAKEN'],
    [
      LEADER,
      'polis.foundPolis',
      { ...place(), polisId: CREW, name: 'Сайт' },
      'POLIS_ID_TAKEN',
    ],
    [
      LEADER,
      'projects.giveOwnPolis',
      { projectId: GOAL, ownPolisId: CREW, reason },
      'PROJECT_HAS_OWN_POLIS',
    ],
    [
      LEADER,
      'projects.assignAcceptor',
      { projectId: GOAL, acceptorId: LEADER, reason },
      'PROJECT_NOTHING_CHANGED',
    ],
    // Вошёл — и повтор — тем же, кем был: организатором.
    [LEADER, 'polis.leavePolis', of, 'ACCESS_DENIED'],
    [
      LEADER,
      'polis.enterPolis',
      { ...of, ...cause },
      'POLIS_ORGANIZER_ALREADY',
    ],
  ];
  const ends = (): Step[] => [
    [
      LEADER,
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
        LEADER,
        'projects.createProject',
        goal(projectId, name),
        'PROJECT_ID_TAKEN',
      ],
      [LEADER, `projects.${uc}`, { projectId, reason }, 'PROJECT_CLOSED'],
    ]),
  ];

  /** О ком шаг: у заведения дела — само дело. */
  const idOf = (input: object) => {
    const { projectId, polisId } = input as Record<string, string>;
    return projectId ?? polisId ?? '';
  };

  const twice = async ([who, path, input, code]: Step) => {
    await act(who, path, input);
    const before = await files();
    const again = codeOf(await send(who, path, input));
    expect([path, again]).toEqual([path, code]);
    expect(await files()).toEqual(before);
  };

  it('каждое действие дважды подряд — второй записи нет, ответ — «уже так»', async () => {
    for (const step of [...open(), ...ends()]) await twice(step);
  });

  it('сложил роль — на повтор отказ в правах', async () => {
    await act(LEADER, 'polis.foundPolis', place());
    const self = { ...of, personId: LEADER, ...cause };
    await twice([LEADER, 'polis.removeOrganizer', self, 'ACCESS_DENIED']);
  });

  it('повтор опоздал, полис уже закрыт: свой id и роль узнаются, прочее — «закрыт»', async () => {
    for (const [who, path, input] of [...open(), ...ends()]) {
      await act(who, path, input);
    }
    const before = await files();
    const late: Record<string, string | undefined> = {};
    for (const [who, path, input] of open()) {
      // Выход — не «уже так»: вошёл заново, и он вышел бы ещё раз.
      if (path === 'polis.leavePolis') continue;
      if (![TEAM, DEAL].includes(idOf(input))) continue;
      late[path] ??= codeOf(await send(who, path, input));
    }
    expect(late).toEqual({
      'polis.foundPolis': 'POLIS_ID_TAKEN',
      'projects.createProject': 'PROJECT_ID_TAKEN',
      'polis.acceptMember': 'POLIS_CLOSED',
      'polis.grantVoice': 'POLIS_CLOSED',
      'polis.revokeVoice': 'POLIS_CLOSED',
      'polis.excludeMember': 'POLIS_CLOSED',
      'polis.addOrganizer': 'POLIS_CLOSED',
      'polis.changeLeader': 'POLIS_CLOSED',
      'polis.removeOrganizer': 'POLIS_CLOSED',
      'polis.openEnrollment': 'POLIS_CLOSED',
      'polis.closeEnrollment': 'POLIS_CLOSED',
      'polis.joinPolis': 'POLIS_PERIOD_ID_TAKEN',
      'polis.leaveParticipation': 'POLIS_PERIOD_ENDED',
      'polis.addParticipant': 'POLIS_PERIOD_ID_TAKEN',
      'polis.endParticipation': 'POLIS_PERIOD_ENDED',
      'polis.setOutcome': 'POLIS_OUTCOME_SAME',
      'polis.enterPolis': 'POLIS_ORGANIZER_ALREADY',
    });
    expect(await files()).toEqual(before);
  });
});
