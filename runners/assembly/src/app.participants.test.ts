import { beforeEach, describe, expect, it } from 'bun:test';
import { UserCaller } from 'dmg-core';
import {
  AwaitingBus,
  expectErr,
  expectOk,
  MemoryLogger,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import * as v from 'valibot';
import { App } from './app';

// Участники полиса — приложение целиком, данные на диске. Каждый шаг — новое
// приложение, как новый процесс.

const dir = useTempDir('app-participants-');
const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2027, 0, 10);
/** Нурболат ведёт поток, Инна — ментор с голосом, Айдана и Ермек — студенты. */
const [LEADER, INNA, AIDANA, ERMEK] = [
  testUuid('nurbolat'),
  testUuid('inna'),
  testUuid('aidana'),
  testUuid('ermek'),
];
const NAMES = {
  ...{ [LEADER]: 'Нурболат', [INNA]: 'Инна' },
  ...{ [AIDANA]: 'Айдана', [ERMEK]: 'Ермек' },
};
const leader = { personId: LEADER, name: 'Нурболат' };
const inna = { personId: INNA, name: 'Инна' };
const aidana = { personId: AIDANA, name: 'Айдана' };
const ermek = { personId: ERMEK, name: 'Ермек' };
const people = Object.entries(NAMES).map(([uuid, name], at) =>
  person({ uuid, name, telegramId: 1001 + at }),
);
const [P1, P2, P3] = [testUuid('p1'), testUuid('p2'), testUuid('p3')];

let now = T0;
const send = (path: string, input: object, by = LEADER) => {
  const [module = '', uc = ''] = path.split('.');
  return new App(
    { mode: 'test', dataDir: dir().path, users: { people } },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => now },
  ).dispatchByName(
    module,
    { uc, input },
    new UserCaller({ uuid: by }),
    testTrace(),
  );
};
const basis = 'так решили';

let polisId: string;
/** Действие над потоком. */
const act = async <T = object>(uc: string, input: object = {}, by = LEADER) =>
  expectOk(await send(`polis.${uc}`, { polisId, ...input }, by)) as T;
const refused = async (
  code: string,
  uc: string,
  input: object = {},
  by = LEADER,
) =>
  expectErr(await send(`polis.${uc}`, { polisId, ...input }, by), code).payload;

beforeEach(async () => {
  now = T0;
  const input = { name: 'Весна', leaderId: LEADER, organizerIds: [INNA] };
  const made = await send('polis.registerPolis', { ...input, basis });
  ({ polisId } = expectOk(made) as { polisId: string });
});

const participants = async () =>
  (await act<{ participants: object[] }>('getParticipants')).participants;
const history = async (filter: object = {}) =>
  (
    expectOk(
      await send('history.getHistory', { objectId: polisId, ...filter }),
    ) as { records: { kind: string }[] }
  ).records;
const kindsOf = async (personId: string) =>
  (await history({ personId })).map(({ kind }) => kind);

describe('App: участники полиса', () => {
  it('ушла, не назвав причины, и вернулась в тот же день — два периода; запоздавший уход второго не закрывает', async () => {
    await act('openEnrollment');
    expect(await act('joinPolis', { periodId: P1 }, AIDANA)).toEqual({
      periodId: P1,
    });
    now = T0 + DAY;
    await act('leaveParticipation', { periodId: P1 }, AIDANA);
    await act('joinPolis', { periodId: P2 }, AIDANA);

    const twice = { periodId: P1 };
    await refused('POLIS_PERIOD_ENDED', 'leaveParticipation', twice, AIDANA);
    const ended = { personId: AIDANA, periodId: P1, basis };
    await refused('POLIS_PERIOD_ENDED', 'endParticipation', ended);

    expect(await participants()).toEqual([
      {
        person: aidana,
        periods: [
          {
            periodId: P1,
            came: { at: T0, how: 'joined' },
            gone: { at: T0 + DAY, how: 'left' },
          },
          { periodId: P2, came: { at: T0 + DAY, how: 'joined' } },
        ],
      },
    ]);
    expect(await kindsOf(AIDANA)).toEqual([
      ...['participantJoined', 'participantLeft', 'participantJoined'],
    ]);
  });

  it('набор закрыт — вступить нельзя, добавить можно; занятый id говорит раньше набора и участия', async () => {
    await refused('POLIS_ENROLLMENT_CLOSED', 'joinPolis', {}, AIDANA);
    const added = { personId: ERMEK, periodId: P1 };
    expect(await act('addParticipant', added, INNA)).toEqual({ periodId: P1 });
    expect(await act('getPolis')).not.toHaveProperty('enrollmentOpen', true);

    await act('openEnrollment', {}, INNA);
    expect(await act('getPolis')).toMatchObject({ enrollmentOpen: true });
    const list = expectOk(await send('polis.listPolises', {}));
    expect(list).toMatchObject([{ polisId, enrollmentOpen: true }]);
    await act('joinPolis', { periodId: P2 }, AIDANA);
    await act('closeEnrollment');
    await act('leaveParticipation', { basis: 'переезд' }, AIDANA);

    const again = { periodId: P2 };
    const taken = 'POLIS_PERIOD_ID_TAKEN';
    expect(await refused(taken, 'joinPolis', again, AIDANA)).toEqual(again);
    expect(await refused(taken, 'addParticipant', added)).toEqual({
      periodId: P1,
    });
    expect(await participants()).toEqual([
      {
        person: ermek,
        periods: [{ periodId: P1, came: { at: T0, how: 'added' } }],
      },
      {
        person: aidana,
        periods: [
          {
            periodId: P2,
            came: { at: T0, how: 'joined' },
            gone: { at: T0, how: 'left', basis: 'переезд' },
          },
        ],
      },
    ]);
    expect((await history()).map(({ kind }) => kind).slice(3)).toEqual([
      ...['participantAdded', 'enrollmentOpened', 'participantJoined'],
      ...['enrollmentClosed', 'participantLeft'],
    ]);
  });

  it('приняли в члены — период закончен с пометкой, записи об уходе нет; вышла — снова может быть участником', async () => {
    for (const personId of [ERMEK, AIDANA]) {
      await act('addParticipant', { personId, basis: 'оплатили' });
    }
    now = T0 + DAY;
    const member = { personId: AIDANA, voice: false, basis };
    await act('acceptMember', member);

    const [first, second] = await participants();
    expect(first).not.toHaveProperty('periods.0.gone');
    expect(second).toMatchObject({
      person: aidana,
      periods: [
        {
          came: { at: T0, how: 'added', basis: 'оплатили' },
          gone: { at: T0 + DAY, how: 'accepted' },
        },
      ],
    });
    expect(await kindsOf(AIDANA)).toEqual(['participantAdded', 'accepted']);
    const { members } = await act<{ members: object[] }>('getPolis');
    expect(members).toMatchObject([
      ...[{ person: leader }, { person: inna }, { person: aidana }],
    ]);
    const add = { personId: AIDANA };
    await refused('POLIS_ALREADY_MEMBER', 'addParticipant', add);

    await act('leavePolis', {}, AIDANA);
    await act('addParticipant', add);
    const [, back] = await participants();
    expect(back).toMatchObject({ periods: [{}, { came: { how: 'added' } }] });
  });

  it('итог меняли и у ушедшей: в ответе — нынешний, в истории — все, с днём и автором', async () => {
    for (const personId of [ERMEK, AIDANA]) {
      await act('addParticipant', { personId });
    }
    const set = (outcome: string, by: string) =>
      act('setOutcome', { personId: AIDANA, outcome }, by);
    await set('Пройден', INNA);
    now = T0 + DAY;
    await act('endParticipation', { personId: AIDANA, basis: 'окончила' });
    await set('Не освоен', LEADER);
    now = T0 + 2 * DAY;
    await set('Пройден', LEADER);

    const said = { text: 'Пройден', at: T0 + 2 * DAY, by: leader };
    const all = await participants();
    expect(all).toMatchObject([
      { person: ermek },
      { person: aidana, outcome: said },
    ]);
    expect(all[0]).not.toHaveProperty('outcome');
    expect((await history({ personId: AIDANA })).slice(1)).toMatchObject([
      { at: T0, by: inna, outcome: 'Пройден', was: { outcome: null } },
      { kind: 'participationEnded', by: leader, basis: { text: 'окончила' } },
      { by: leader, outcome: 'Не освоен', was: { outcome: 'Пройден' } },
      { by: leader, outcome: 'Пройден', was: { outcome: 'Не освоен' } },
    ]);
  });

  it('причину исправил автор — в участниках она новая', async () => {
    await act('addParticipant', { personId: AIDANA, basis: 'оплатла' });
    await act('leaveParticipation', { basis: 'уехала' }, AIDANA);
    await act('correctBasis', { record: 4, basis: 'оплатила' });
    await act('correctBasis', { record: 5, basis: 'переезд' }, AIDANA);

    const reasons = [
      { came: { basis: 'оплатила' }, gone: { basis: 'переезд' } },
    ];
    expect(await participants()).toMatchObject([{ periods: reasons }]);
    expect((await history()).slice(3, 5)).toMatchObject([
      { basis: { text: 'оплатила', previous: [{ text: 'оплатла' }] } },
      { basis: { text: 'переезд', previous: [{ text: 'уехала' }] } },
    ]);
  });

  it('id периода — id самого полиса: истории остаются целы', async () => {
    const before = await history();
    await act('addParticipant', { personId: ERMEK, periodId: polisId });
    expect(await history()).toMatchObject([
      ...before,
      { kind: 'participantAdded', periodId: polisId },
    ]);
    await act('addParticipant', { personId: AIDANA, periodId: P3 });
    const res = await send('history.getHistory', { objectId: P3 });
    expectErr(res, 'HISTORY_NOT_FOUND');
  });
});

describe('App: участия человека', () => {
  const list = async (personId: string, parentId?: string) => {
    const input = { personId, parentId };
    const res = await send('polis.listPersonParticipations', input, INNA);
    return JSON.parse(JSON.stringify(expectOk(res)));
  };
  /** Поток внутри школы, Айдана — его участница с этого дня. */
  const flow = async (name: string, periodId: string) => {
    const made = { parentId: polisId, kind: 'project', leaderId: LEADER };
    const input = { ...made, name, basis };
    const res = await send('polis.foundPolis', input);
    const { polisId: id } = expectOk(res) as { polisId: string };
    const added = { polisId: id, personId: AIDANA, periodId };
    await act('addParticipant', added);
    return id;
  };

  it('все полисы — по дню первого прихода; ушедшая и её итог видны', async () => {
    const first = await flow('Поток 1', P1);
    now = T0 + DAY;
    const second = await flow('Поток 2', P2);
    await act('addParticipant', { personId: AIDANA, periodId: P3 });
    now = T0 + 2 * DAY;
    // Запись меняет место полиса в файле, а порядок ответа — нет.
    const left = { polisId: first, personId: AIDANA, basis };
    await act('endParticipation', left);
    await act('setOutcome', { ...left, outcome: 'Пройден' }, LEADER);

    const all = await list(AIDANA);

    expect(all[0]).toMatchObject({
      polis: { polisId: first, name: 'Поток 1', kind: 'project' },
      periods: [{ periodId: P1, gone: { how: 'ended', basis } }],
      outcome: { text: 'Пройден', by: leader },
    });
    const rest = [second, polisId].toSorted();
    expect(all.slice(1)).toMatchObject(
      rest.map((id) => ({ polis: { polisId: id } })),
    );
    expect(await list(AIDANA, polisId)).toMatchObject([
      { polis: { polisId: first } },
      { polis: { polisId: second } },
    ]);
    expect(await list(INNA)).toEqual([]);
  });
});

/** Ответы, какими их ждёт приложение на теге `v0.9.0`: короткая копия схем. */
const Person = v.object({ personId: v.string(), name: v.optional(v.string()) });
const OldPolis = v.object({
  ...{ polisId: v.string(), name: v.string(), kind: v.string() },
  ...{ since: v.number(), leader: Person },
  members: v.array(
    v.object({ person: Person, since: v.number(), voice: v.boolean() }),
  ),
});
const OldAccepted = v.strictObject({
  ...{ kind: v.literal('accepted'), no: v.number(), at: v.number() },
  ...{ by: Person, person: Person, voice: v.boolean() },
  basis: v.object({ text: v.string(), at: v.number() }),
});

describe('App: участники и прежний код', () => {
  it('v0.9.0 читает полис с участниками и приём бывшего участника', async () => {
    await act('openEnrollment');
    for (const personId of [AIDANA, ERMEK]) {
      await act('addParticipant', { personId });
    }
    await act('acceptMember', { personId: AIDANA, voice: true, basis });

    const { members } = v.parse(OldPolis, await act('getPolis'));
    expect(members.map((member) => member.person)).toEqual([
      ...[leader, inna, aidana],
    ]);
    const accepted = v.parse(OldAccepted, (await history()).at(-1));
    expect(accepted.person).toEqual(aidana);
  });

  it('полис, записанный прежним кодом, читается без участников и сам не переписывается', async () => {
    const uuid = testUuid('old');
    // Строка — из `polis.polis.json` кода `v0.9.0`, id свои.
    const old = {
      ...{ uuid, createdAt: T0, updatedAt: T0, version: 1 },
      ...{ name: 'gis', formerNames: [], leaderId: LEADER, lastRecord: 1 },
      members: [
        {
          ...{ personId: LEADER, since: T0 },
          ...{ voiceSince: T0, organizerSince: T0 },
        },
      ],
    };
    const file = dir().file('polis.polis.json');
    await Bun.write(file, JSON.stringify([old]));
    polisId = uuid;

    expect(await participants()).toEqual([]);
    await refused('POLIS_ENROLLMENT_CLOSED', 'joinPolis', {}, AIDANA);
    expect(await Bun.file(file).json()).toEqual([old]);

    await act('acceptMember', { personId: ERMEK, voice: false, basis });
    const [row] = await Bun.file(file).json();
    expect(row).not.toHaveProperty('participants');
    expect(row).not.toHaveProperty('enrollmentOpen');

    await act('addParticipant', { personId: AIDANA });
    expect(await participants()).toMatchObject([{ person: aidana }]);
  });
});
