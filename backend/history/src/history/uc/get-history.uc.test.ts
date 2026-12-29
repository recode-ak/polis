import { beforeEach, describe, expect, it } from 'bun:test';
import type { LoggedRecord } from '@polis/be-app';
import { HistoryModuleDef } from '@polis/domain/history';
import type { PolisEvents } from '@polis/domain/polis/contract';
import type {
  PastStagesEvents,
  ProjectEvents,
  TaskEvents,
} from '@polis/domain/projects/contract';
import { GetUsersByIdsUcDef, UserModuleDef } from '@polis/domain/user/contract';
import { CoreErrors, GuestCaller, ok } from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  StubFacade,
  TEST_TRACE,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import { GetHistoryUc } from './get-history.uc';

const LEADER = testUuid('nurbolat');
const VERA = testUuid('vera');
/** Сервис людей его не знает. */
const OLEG = testUuid('oleg');
const ID = testUuid('object');
const T1 = Date.UTC(2027, 1, 1);

const leader = { personId: LEADER, name: 'Нурболат' };
const vera = { personId: VERA, name: 'Вера' };
const oleg = { personId: OLEG };

let users: StubFacade<typeof UserModuleDef>;
let uc: GetHistoryUc;
let records: LoggedRecord[];
beforeEach(() => {
  records = [];
  users = new StubFacade(UserModuleDef);
  users.answer(GetUsersByIdsUcDef, ({ userIds }) => {
    const known = [leader, vera].filter((p) => userIds.includes(p.personId));
    const rest = { telegramId: 1001, nick: 'nick', createdAt: 0 };
    return ok({
      users: known.map(({ personId: uuid, name }) => ({ uuid, name, ...rest })),
      unavailable: [],
    });
  });
  const deps = {
    app: testAppContext().app,
    facades: new ModuleFacades([users]),
    records: { of: async (id: string) => (id === ID ? records : []) },
  };
  uc = new GetHistoryUc(deps, HistoryModuleDef);
});

const get = (input: object = {}) =>
  uc.handle({ objectId: ID, ...input }, new GuestCaller(), TEST_TRACE);

/** Ответ как есть: сравнивается весь, тип записи тут мешал бы. */
const answer = async (): Promise<unknown> => expectOk(await get());

/** Что хранит событие и что вместо этого в ответе; остальное — как хранится. */
type Case = { readonly stored: object; readonly shown?: object };
const said = (text: string) => ({ text, at: T1 });

const about = { personId: OLEG, basis: 'дизайн' };
const aboutShown = { person: oleg, basis: said('дизайн') };
const text = { name: 'u8' };
const periodId = testUuid('period');

/** Вид без строки не соберётся: таблица — договор с приложением. */
const POLIS: Record<keyof typeof PolisEvents, Case> = {
  registered: {
    stored: {
      ...{ name: 'u7', personId: LEADER, basis: 'дизайн' },
      ...{ polisKind: 'project', parent: { polisId: ID, name: 'gis' } },
      ownerApp: 'open-school',
    },
    shown: {
      ...{ name: 'u7', person: leader, basis: said('дизайн') },
      ...{ polisKind: 'project', parent: { polisId: ID, name: 'gis' } },
      ownerApp: 'open-school',
    },
  },
  described: { stored: { description: 'Полис', was: { description: null } } },
  voicePath: { stored: { voicePath: 'Дело', was: { voicePath: 'Полгода' } } },
  renamed: { stored: { ...text, was: { name: 'u7' } } },
  accepted: {
    stored: { ...about, voice: true },
    shown: { ...aboutShown, voice: true },
  },
  voiceGranted: { stored: about, shown: aboutShown },
  voiceRevoked: { stored: about, shown: aboutShown },
  excluded: { stored: about, shown: aboutShown },
  left: { stored: about, shown: aboutShown },
  organizerAdded: { stored: about, shown: aboutShown },
  organizerRemoved: { stored: about, shown: aboutShown },
  entered: {
    stored: { ...about, from: { polisId: ID, name: 'gis' } },
    shown: { ...aboutShown, from: { polisId: ID, name: 'gis' } },
  },
  leaderChanged: {
    stored: { personId: VERA, previousLeaderId: OLEG, basis: 'Решили.\nВсе' },
    shown: { person: vera, previousLeader: oleg, basis: said('Решили.\nВсе') },
  },
  ownerAppSet: {
    stored: {
      ...{ ownerApp: 'open-school', basis: 'переехали' },
      was: { ownerApp: null },
    },
    shown: {
      ...{ ownerApp: 'open-school', basis: said('переехали') },
      was: { ownerApp: null },
    },
  },
  kindChanged: {
    stored: {
      ...{ polisKind: 'department', basis: 'без срока' },
      was: { polisKind: 'project' },
    },
    shown: {
      ...{ polisKind: 'department', basis: said('без срока') },
      was: { polisKind: 'project' },
    },
  },
  enrollmentOpened: { stored: {} },
  enrollmentClosed: { stored: {} },
  participantJoined: {
    stored: { personId: OLEG, periodId },
    shown: { person: oleg, periodId },
  },
  participantAdded: {
    stored: { ...about, periodId },
    shown: { ...aboutShown, periodId },
  },
  participantLeft: {
    stored: { ...about, periodId },
    shown: { ...aboutShown, periodId },
  },
  participationEnded: {
    stored: { ...about, periodId },
    shown: { ...aboutShown, periodId },
  },
  outcomeSet: {
    stored: { ...about, outcome: 'Пройден', was: { outcome: null } },
    shown: { ...aboutShown, outcome: 'Пройден', was: { outcome: null } },
  },
  closed: {
    stored: { basis: 'Проект «Заказ» выполнен' },
    shown: { basis: said('Проект «Заказ» выполнен') },
  },
  moved: {
    stored: { ...about, voice: true, from: { polisId: ID, name: 'gis' } },
    shown: { ...aboutShown, voice: true, from: { polisId: ID, name: 'gis' } },
  },
  wordsCorrected: {
    stored: {
      ...{ record: 2, field: 'basis', text: 'дизайн сайта' },
      was: { text: 'дизайн' },
    },
  },
};

const stage = 1;
const why = { reason: 'так' };
const whyShown = { reason: said('так') };
const PROJECT: Record<
  keyof typeof ProjectEvents | keyof typeof PastStagesEvents,
  Case
> = {
  created: {
    stored: { name: 'Сайт', result: 'Есть', managerId: VERA },
    shown: { name: 'Сайт', result: 'Есть', manager: vera },
  },
  changed: {
    stored: {
      ...{ customer: 'Клиника', due: null, ...why },
      was: { customer: null, due: '2027-03-01' },
    },
    shown: {
      ...{ customer: 'Клиника', due: null, ...whyShown },
      was: { customer: null, due: '2027-03-01' },
    },
  },
  managerAssigned: {
    stored: { managerId: VERA, ...why, was: { managerId: OLEG } },
    shown: { manager: vera, ...whyShown, was: { manager: oleg } },
  },
  acceptorAssigned: {
    stored: { acceptorId: VERA, ...why, was: { acceptorId: OLEG } },
    shown: { acceptor: vera, ...whyShown, was: { acceptor: oleg } },
  },
  ownPolisGiven: {
    stored: {
      ...{ ownPolis: { polisId: ID, name: 'Команда' }, managerId: VERA },
      ...{ ...why, was: { managerId: OLEG } },
    },
    shown: {
      ...{ ownPolis: { polisId: ID, name: 'Команда' }, manager: vera },
      ...{ ...whyShown, was: { manager: oleg } },
    },
  },
  stageAdded: {
    stored: {
      ...{ stage, name: 'Показ', result: 'Есть', check: 'Глазами' },
      ...{ due: '2027-03-01', before: 3, splitFrom: 2 },
    },
  },
  stageChanged: { stored: { stage, name: 'Суть', was: { name: 'Показ' } } },
  stageDueMoved: {
    stored: { stage, due: null, ...why, was: { due: '2027-03-01' } },
    shown: { stage, due: null, ...whyShown, was: { due: '2027-03-01' } },
  },
  stageSplit: { stored: { stage, ...why }, shown: { stage, ...whyShown } },
  stageRemoved: { stored: { stage, ...why }, shown: { stage, ...whyShown } },
  stageStarted: { stored: { stage } },
  stageSubmitted: {
    stored: { stage, ready: 'Текст', where: 'docs' },
    shown: { stage, ready: said('Текст'), where: said('docs') },
  },
  stageAccepted: {
    stored: { stage, words: 'Да', customer: 'Клиника' },
    shown: { stage, words: said('Да'), customer: 'Клиника' },
  },
  stageReturned: {
    stored: { stage, words: 'Нет цен' },
    shown: { stage, words: said('Нет цен') },
  },
  goalStarted: { stored: { happened: { day: '2026-05-10', imported: true } } },
  goalSubmitted: {
    stored: { ready: 'Макет', where: 'figma' },
    shown: { ready: said('Макет'), where: said('figma') },
  },
  goalReturned: {
    stored: { words: 'Нет цен', customer: 'Клиника', saidBy: 'Анна' },
    shown: { words: said('Нет цен'), customer: 'Клиника', saidBy: 'Анна' },
  },
  completed: {
    stored: { words: 'Сайт открыт' },
    shown: { words: said('Сайт открыт') },
  },
  stopped: {
    stored: { ...why, cancelled: true },
    shown: { ...whyShown, cancelled: true },
  },
  wordsCorrected: {
    stored: { record: 2, field: 'ready', text: 'Б', was: { text: 'А' } },
  },
};

const goal = { projectId: ID, name: 'Сайт' };
const DUE = '2027-03-01';
const APP_TASK = {
  ...{ taskKind: 'joinRequest', key: 'k1', refs: { id: 'g1' } },
  ...{ polisId: ID, goal, text: 'Заявка', due: DUE, since: 1, expiresAt: T1 },
};
const TASK: Record<keyof typeof TaskEvents, Case> = {
  created: {
    stored: {
      ...{ polisId: ID, text: 'Позвонить', due: '2027-03-01', goal },
      assigneeId: OLEG,
    },
    shown: {
      ...{ polisId: ID, text: 'Позвонить', due: '2027-03-01', goal },
      assignee: oleg,
    },
  },
  taken: { stored: {} },
  moved: { stored: { goal: null, was: { goal } } },
  assigned: {
    stored: {
      ...{ ...why, assigneeId: OLEG },
      was: { assigneeId: VERA, personIds: [VERA, OLEG] },
    },
    shown: {
      ...{ ...whyShown, assignee: oleg },
      was: { assignee: vera, people: [vera, oleg] },
    },
  },
  changed: {
    stored: { text: 'Написать', due: null, was: { text: 'А', due: DUE } },
  },
  completed: { stored: {} },
  declined: {
    stored: { ...why, waits: true },
    shown: { ...whyShown, waits: true },
  },
  cancelled: { stored: why, shown: whyShown },
  became: { stored: { projectId: ID } },
  appOpened: {
    stored: { ...APP_TASK, personIds: [VERA, OLEG] },
    shown: { ...APP_TASK, people: [vera, oleg] },
  },
  appChanged: {
    stored: {
      ...{ polisId: ID, goal: null, refs: {}, expiresAt: T1 },
      ...{ personIds: [OLEG], was: { goal, personIds: [VERA] } },
    },
    shown: {
      ...{ polisId: ID, goal: null, refs: {}, expiresAt: T1 },
      ...{ people: [oleg], was: { goal, people: [vera] } },
    },
  },
  appClosed: { stored: { outcome: 'done' } },
};

const KINDS = [
  ...Object.entries(POLIS).map((row) => ['polis', ...row] as const),
  ...Object.entries(PROJECT).map((row) => ['project', ...row] as const),
  ...Object.entries(TASK).map((row) => ['task', ...row] as const),
];

describe('GetHistoryUc', () => {
  it.each(KINDS)('%s, %s: событие → запись в ответе', async (...row) => {
    const [object, kind, { stored, shown = stored }] = row;
    const head = { kind, no: 7, at: T1 };
    records = [{ object, ...head, by: LEADER, ...stored }];

    expect(await answer()).toStrictEqual({
      object,
      records: [{ ...head, by: leader, ...shown }],
    });
  });

  it.each(KINDS)(
    '%s, %s: записало приложение — app, а не by',
    async (...row) => {
      const [object, kind, { stored }] = row;
      const head = { kind, no: 7, at: T1, app: 'open-school' };
      records = [{ object, ...head, ...stored }];

      const [record] = expectOk(await get()).records;

      expect(record).toMatchObject(head);
      expect(record?.by).toBeUndefined();
    },
  );

  it.each([
    ['completed', {}, {}],
    ['stopped', why, whyShown],
    [
      'stopped',
      { ...why, became: 'company' },
      { ...whyShown, became: 'company' },
    ],
  ] as const)(
    '%s: чего не назвали, того поля нет — и у прежних записей',
    async (kind, stored, shown) => {
      const head = { kind, no: 7, at: T1 };
      records = [{ object: 'project', ...head, by: LEADER, ...stored }];
      expect(await answer()).toStrictEqual({
        object: 'project',
        records: [{ ...head, by: leader, ...shown }],
      });
    },
  );

  it.each([
    [
      'created',
      { ...text, result: 'Есть', check: 'Глазами', goal, before: goal },
    ],
    ['changed', { check: null, was: { check: 'Глазами' } }],
    [
      'completed',
      { acceptance: { basis: 'customer', customer: 'Клиника', saidBy: 'А' } },
    ],
  ] as const)('вложенная цель, %s: её поля читаются', async (kind, stored) => {
    const by = kind === 'created' ? { managerId: VERA } : {};
    const shown = kind === 'created' ? { manager: vera } : {};
    const head = { kind, no: 7, at: T1 };
    records = [{ object: 'project', ...head, by: LEADER, ...by, ...stored }];
    expect(await answer()).toStrictEqual({
      object: 'project',
      records: [{ ...head, by: leader, ...shown, ...stored }],
    });
  });

  it.each([
    [
      'created',
      { polisId: ID, text: 'А', personIds: [VERA, OLEG] },
      { polisId: ID, text: 'А', people: [vera, oleg] },
    ],
    ['declined', why, whyShown],
    [
      'assigned',
      { ...why, personIds: [VERA, OLEG], was: { assigneeId: OLEG } },
      { ...whyShown, people: [vera, oleg], was: { assignee: oleg } },
    ],
    [
      'assigned',
      { ...why, assigneeId: OLEG, was: { personIds: [VERA] } },
      { ...whyShown, assignee: oleg, was: { people: [vera] } },
    ],
    [
      'changed',
      { text: 'Б', was: { text: 'А' } },
      { text: 'Б', was: { text: 'А' } },
    ],
  ] as const)(
    'задача, %s: чего в записи нет, того нет и в ответе',
    async (kind, stored, shown) => {
      const head = { kind, no: 7, at: T1 };
      records = [{ object: 'task', ...head, by: LEADER, ...stored }];
      expect(await answer()).toStrictEqual({
        object: 'task',
        records: [{ ...head, by: leader, ...shown }],
      });
    },
  );

  const request = { taskKind: 'joinRequest', key: 'k1', refs: { id: 'g1' } };
  it.each([
    [
      'appOpened',
      { ...request, polisId: ID, text: 'А', personIds: [VERA, OLEG] },
      { ...request, polisId: ID, text: 'А', people: [vera, oleg] },
    ],
    [
      'appChanged',
      {
        personIds: [OLEG],
        due: null,
        was: { personIds: [VERA], due: '2027-01-15' },
      },
      { people: [oleg], due: null, was: { people: [vera], due: '2027-01-15' } },
    ],
    [
      'appChanged',
      { text: 'Б', was: { text: 'А' } },
      { text: 'Б', was: { text: 'А' } },
    ],
    ['appClosed', { outcome: 'expired' }, { outcome: 'expired' }],
  ] as const)(
    'задача приложения, %s: записало оно, людей — по именам',
    async (kind, stored, shown) => {
      const head = { kind, no: 7, at: T1, app: 'open-school' };
      records = [{ object: 'task', ...head, ...stored }];
      const said = { object: 'task', records: [{ ...head, ...shown }] };
      expect(await answer()).toEqual(said);
    },
  );

  it('прежняя запись о заведении — без вида, родителя, причины и хозяина', async () => {
    const head = { kind: 'registered', no: 1, at: T1 };
    const old = { name: 'u7', personId: LEADER };
    records = [{ object: 'polis', ...head, by: LEADER, ...old }];
    expect(await answer()).toStrictEqual({
      object: 'polis',
      records: [{ ...head, by: leader, name: 'u7', person: leader }],
    });
  });

  /** Виды с днём события: перенесённое или опоздавшее. */
  const DATED = [
    ['polis', 'registered', POLIS.registered],
    ['polis', 'participantJoined', POLIS.participantJoined],
    ['polis', 'participantAdded', POLIS.participantAdded],
    ['polis', 'participantLeft', POLIS.participantLeft],
    ['polis', 'participationEnded', POLIS.participationEnded],
    ['polis', 'outcomeSet', POLIS.outcomeSet],
    ['polis', 'closed', POLIS.closed],
    ['project', 'created', PROJECT.created],
    ['project', 'completed', PROJECT.completed],
    ['project', 'stopped', PROJECT.stopped],
    ['task', 'appOpened', TASK.appOpened],
    ['task', 'appClosed', TASK.appClosed],
  ] as const;

  it.each(DATED)(
    '%s, %s: день события — рядом с днём записи; примерный и перенесённое видно',
    async (object, kind, { stored, shown = stored }: Case) => {
      const head = { kind, no: 7, at: T1 };
      const happened = { day: '2025-05-14', approximate: true, imported: true };
      records = [{ object, ...head, by: LEADER, ...stored, happened }];
      expect(await answer()).toStrictEqual({
        object,
        records: [{ ...head, by: leader, ...shown, happened }],
      });
    },
  );

  it.each([
    'participantAdded',
    'participantLeft',
    'participationEnded',
    'outcomeSet',
  ] as const)('%s без причины — поля basis нет', async (kind) => {
    const head = { kind, no: 7, at: T1 };
    const { basis: _, ...stored } = POLIS[kind].stored as typeof about;
    records = [{ object: 'polis', ...head, by: LEADER, ...stored }];
    const [record] = expectOk(await get()).records;
    expect(record).toHaveProperty('person', oleg);
    expect(record).not.toHaveProperty('basis');
  });

  it('проект передан: причина — слова с редакциями, полисы — как записаны', async () => {
    const polis = { polisId: testUuid('gis'), name: 'gis-expert' };
    const moved = { polis, was: { polis: { polisId: ID, name: 'u7' } } };
    const head = { kind: 'changed', no: 2, at: T1 };
    records = [{ object: 'project', ...head, by: LEADER, ...moved, ...why }];
    expect(await answer()).toStrictEqual({
      object: 'project',
      records: [{ ...head, by: leader, ...moved, ...whyShown }],
    });
  });

  it('передача сняла принимающего — кого, видно человеком', async () => {
    const polis = { polisId: testUuid('gis'), name: 'gis-expert' };
    const from = { polis: { polisId: ID, name: 'u7' } };
    const head = { kind: 'changed', no: 2, at: T1 };
    const moved = { polis, acceptorId: null, ...why };
    const was = { ...from, acceptorId: OLEG };
    records = [{ object: 'project', ...head, by: LEADER, ...moved, was }];
    expect(await answer()).toStrictEqual({
      object: 'project',
      records: [
        {
          ...{ ...head, by: leader, polis, acceptor: null, ...whyShown },
          was: { ...from, acceptor: oleg },
        },
      ],
    });
  });

  it('свой полис снял принимающего — кого, видно человеком', async () => {
    const ownPolis = { polisId: testUuid('team'), name: 'Команда' };
    const head = { kind: 'ownPolisGiven', no: 2, at: T1 };
    const given = { ownPolis, managerId: VERA, acceptorId: null, ...why };
    const was = { managerId: LEADER, acceptorId: OLEG };
    records = [{ object: 'project', ...head, by: LEADER, ...given, was }];
    expect(await answer()).toStrictEqual({
      object: 'project',
      records: [
        {
          ...{ ...head, by: leader, ownPolis, manager: vera },
          ...{ acceptor: null, ...whyShown },
          was: { manager: leader, acceptor: oleg },
        },
      ],
    });
  });

  it('цель из задачи и её перемещения — место и откуда она, как записано', async () => {
    const fromTask = { taskId: ID, text: 'Позвонить' };
    const place = { current: true, fromTask };
    const { stored, shown } = PROJECT.created;
    const head = { kind: 'created', no: 1, at: T1 };
    const row = { object: 'project', by: LEADER };
    const moved = [true, false].map((current, at) => ({
      ...{ kind: 'changed', no: 2 + at, at: T1 },
      ...{ current, was: { current: !current } },
    }));
    records = [
      { ...row, ...head, ...stored, ...place },
      ...moved.map((one) => ({ ...row, ...one })),
    ];
    expect(await answer()).toStrictEqual({
      object: 'project',
      records: [
        { ...head, by: leader, ...shown, ...place },
        ...moved.map((one) => ({ ...one, by: leader })),
      ],
    });
  });

  it.each([
    ['и принимающий снят', { acceptorId: null }, { acceptorId: OLEG }],
    ['принимающего нет', {}, {}],
  ] as const)(
    'свой полис снял цель с «Текущих», %s — видно в записи',
    async (_, left, before) => {
      const ownPolis = { polisId: testUuid('team'), name: 'Команда' };
      const head = { kind: 'ownPolisGiven', no: 2, at: T1 };
      const given = { ownPolis, current: false, ...why };
      const was = { managerId: LEADER, current: true, ...before };
      const row = { ...head, by: LEADER, managerId: VERA, ...given, ...left };
      records = [{ object: 'project', ...row, was }];
      const isLeft = 'acceptorId' in left;
      expect(await answer()).toStrictEqual({
        object: 'project',
        records: [
          {
            ...{ ...head, by: leader, manager: vera, ...given, ...whyShown },
            ...(isLeft && { acceptor: null }),
            was: {
              ...{ manager: leader, current: true },
              ...(isLeft && { acceptor: oleg }),
            },
          },
        ],
      });
    },
  );

  it.each([
    ['назвали', VERA, null, vera, null],
    ['сняли', null, OLEG, null, oleg],
  ])(
    'принимающего %s — где никого, там null',
    async (_, to, from, now, then) => {
      const head = { kind: 'acceptorAssigned', no: 2, at: T1 };
      const stored = { acceptorId: to, ...why, was: { acceptorId: from } };
      records = [{ object: 'project', ...head, by: LEADER, ...stored }];
      expect(await answer()).toStrictEqual({
        object: 'project',
        records: [
          {
            ...{ ...head, by: leader, acceptor: now, ...whyShown },
            was: { acceptor: then },
          },
        ],
      });
    },
  );

  it.each(['stageAccepted', 'stageReturned'] as const)(
    '%s: чьи слова и пометка о принимающем доходят до ответа',
    async (kind) => {
      const head = { kind, no: 7, at: T1, stage };
      for (const whose of [
        { customer: 'Клиника', saidBy: 'Гульнара' },
        { byAcceptor: true },
      ]) {
        const row = { ...head, by: LEADER, words: 'Да', ...whose };
        records = [{ object: 'project', ...row }];
        expect(await answer()).toStrictEqual({
          object: 'project',
          records: [{ ...head, by: leader, words: said('Да'), ...whose }],
        });
      }
    },
  );

  it('срока стадии не было — null: и нового, и прежнего поля всегда есть', async () => {
    const moved = { stage, due: '2027-03-01', was: { due: null } };
    const head = { kind: 'stageDueMoved', no: 3, at: T1 };
    records = [{ object: 'project', ...head, by: VERA, ...moved }];
    expect(await answer()).toStrictEqual({
      object: 'project',
      records: [{ ...head, by: vera, ...moved }],
    });
  });

  /** Регистрация и два приёма, день за днём. */
  const seedCompany = () => {
    const row = (kind: string, no: number, fields: object) => ({
      ...{ object: 'polis', kind, no, at: T1 + no, by: LEADER },
      ...fields,
    });
    records = [
      row('registered', 1, POLIS.registered.stored),
      row('accepted', 2, { ...about, personId: VERA, voice: false }),
      row('accepted', 3, { ...about, voice: false }),
    ];
  };

  it('отборы доходят до записей: человек и миг', async () => {
    seedCompany();
    const numbers = async (input: object) =>
      expectOk(await get(input)).records.map(({ no }) => no);

    expect(await numbers({ personId: VERA })).toEqual([2]);
    expect(await numbers({ since: T1 + 2 })).toEqual([2, 3]);
    expect(await numbers({ personId: VERA, since: T1 + 3 })).toEqual([]);
  });

  it('людей спрашивает один раз', async () => {
    seedCompany();
    expectOk(await get());
    expect(users.received).toHaveLength(1);
  });

  it('id незнаком — HISTORY_NOT_FOUND, людей не спрашивают', async () => {
    const objectId = testUuid('missing');
    const error = expectErr(await get({ objectId }), 'HISTORY_NOT_FOUND');
    expect(error.payload).toEqual({ objectId });
    expect(users.received).toEqual([]);
  });

  it('опечатка в отборе — отказ, а не вся история', async () => {
    seedCompany();
    expectErr(await get({ personID: VERA }), 'INPUT_VALIDATION');
  });

  it('сервис людей молчит — записи без имён, а не отказ', async () => {
    seedCompany();
    users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'user' }),
    );
    const [, accepted] = expectOk(await get()).records;
    expect(accepted).toMatchObject({ no: 2, basis: { text: 'дизайн' } });
    expect(accepted?.by).toStrictEqual({ personId: LEADER });
    expect(accepted).toHaveProperty('person', { personId: VERA });
  });

  it('сервис людей сломался — его отказ как есть', async () => {
    seedCompany();
    users.answer(GetUsersByIdsUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await get(), 'SERVER_INTERNAL');
  });
});
