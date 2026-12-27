import { beforeEach, describe, expect, it } from 'bun:test';
import { PolisClosing, PolisModuleDef } from '@polis/domain/polis';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { createPolisModule } from '../../polis.module';
import {
  as,
  DANA,
  LEADER,
  MARAT,
  OLEG,
  POLIS,
  PolisUcStand,
  T0,
  T1,
  VERA,
} from './polis-uc.fixture';

// Полис закрыт вслед за проектом: что он ещё принимает, а на что отвечает
// отказом, — по каждой команде модуля.

const TEAM = testUuid('команда');
const NEW = testUuid('saule');
/** Участник с самого начала. */
const ERMEK = testUuid('ermek');
const PERIOD = testUuid('p1');
const why = 'так решили';
const basis = 'Проект «Заказ» выполнен';
/** Записи команды: заведение, четыре приёма, организатор, участник, закрытие. */
const CLOSED_RECORD = 8;

/** Вход каждой команды: от кого, что и чем закрытый полис отвечает. */
const COMMANDS: Readonly<Record<string, readonly [string, object, string]>> = {
  renamePolis: [LEADER, { name: 'Другая' }, 'POLIS_CLOSED'],
  describePolis: [LEADER, { description: 'Дело' }, 'POLIS_CLOSED'],
  setVoicePath: [LEADER, { text: 'Сдать стадию.' }, 'POLIS_CLOSED'],
  acceptMember: [
    ...([LEADER, { personId: NEW, voice: true, basis: why }] as const),
    'POLIS_CLOSED',
  ],
  grantVoice: [LEADER, { personId: DANA, basis: why }, 'POLIS_CLOSED'],
  revokeVoice: [LEADER, { personId: OLEG, basis: why }, 'POLIS_CLOSED'],
  excludeMember: [LEADER, { personId: OLEG, basis: why }, 'POLIS_CLOSED'],
  addOrganizer: [LEADER, { personId: OLEG, basis: why }, 'POLIS_CLOSED'],
  removeOrganizer: [LEADER, { personId: VERA, basis: why }, 'POLIS_CLOSED'],
  changeLeader: [LEADER, { personId: VERA, basis: why }, 'POLIS_CLOSED'],
  openEnrollment: [LEADER, {}, 'POLIS_CLOSED'],
  closeEnrollment: [LEADER, {}, 'POLIS_CLOSED'],
  joinPolis: [NEW, {}, 'POLIS_CLOSED'],
  addParticipant: [LEADER, { personId: NEW }, 'POLIS_CLOSED'],
  endParticipation: [LEADER, { personId: ERMEK, basis: why }, 'POLIS_CLOSED'],
  setOwnerApp: [LEADER, { ownerApp: 'open-school', basis: why }, 'ok'],
  enterPolis: [MARAT, { basis: why }, 'ok'],
  setOutcome: [LEADER, { personId: ERMEK, outcome: 'Прошёл' }, 'ok'],
  leaveParticipation: [ERMEK, {}, 'ok'],
  leavePolis: [OLEG, {}, 'ok'],
  correctBasis: [MARAT, { record: CLOSED_RECORD, basis: 'Сайт сдан' }, 'ok'],
};

let stand: PolisUcStand;
beforeEach(async () => {
  stand = new PolisUcStand();
  stand.know({ [NEW]: 'Сауле', [LEADER]: 'Нурболат' });
  const parent = stand.seed();
  // Марат — организатор родителя: ему и входить.
  const marat = { personId: MARAT, basis: why };
  expectOk(parent.accept({ ...marat, voice: true }, LEADER, T0));
  expectOk(parent.addOrganizer(marat, LEADER, T0));
  stand.repo.seed(parent.snapshot());
  const team = stand.seedInside('команда', 'project');
  for (const [personId, voice] of [
    [VERA, true],
    [MARAT, true],
    [OLEG, true],
    [DANA, false],
  ] as const) {
    expectOk(team.accept({ personId, voice, basis: why }, LEADER, T0));
  }
  expectOk(team.addOrganizer({ personId: VERA, basis: why }, LEADER, T0));
  const ermek = { personId: ERMEK, periodId: PERIOD };
  expectOk(team.addParticipant(ermek, LEADER, T0));
  team.pullEvents();
  // Закрыл Марат: ему и исправлять слова закрытия.
  expectOk(new PolisClosing(team, parent).run(basis, MARAT, T0));
  await stand.events.put(
    team.pullEvents().map((event) => ({
      ...event,
      eventId: crypto.randomUUID(),
      aggregateId: TEAM,
    })),
  );
  stand.repo.seed(team.snapshot());
});

const act = (uc: string, by: string, input: object) =>
  createPolisModule(stand.deps).dispatch(
    { uc, input } as never,
    as(by),
    TEST_TRACE,
  );

describe('закрытый полис', () => {
  it('команды — все, кроме заведения, самого закрытия и смены вида', () => {
    const names = PolisModuleDef.useCases
      .filter(({ type }) => type === 'command')
      .map(({ name }) => String(name));
    const apart = [
      ...['registerPolis', 'foundPolis'],
      ...['closePolis', 'setPolisKind'],
    ];
    expect(names.sort()).toEqual([...apart, ...Object.keys(COMMANDS)].sort());
  });

  it.each(Object.entries(COMMANDS))('%s', async (uc, [by, input, answer]) => {
    const res = await act(uc, by, { polisId: TEAM, ...input });

    const code = res.ok ? 'ok' : (res.error as { code: string }).code;
    expect(code).toBe(answer);
    if (!res.ok) return stand.expectNothingWritten();
    expect(stand.ctx.published).toHaveLength(1);
    expect(stand.repo.restoredOrThrow(TEAM).isClosed).toBe(true);
  });

  it('право считают раньше закрытия', async () => {
    const res = await act('renamePolis', OLEG, { polisId: TEAM, name: 'Моя' });
    expectErr(res, 'ACCESS_DENIED');
  });

  it('завести внутри — отказ; повтор с занятым id слышит «id занят»', async () => {
    const input = {
      ...{ parentId: TEAM, kind: 'project', name: 'Школа' },
      ...{ leaderId: NEW, basis: why },
    };
    expectErr(await act('foundPolis', LEADER, input), 'POLIS_CLOSED');
    const again = { ...input, polisId: POLIS };
    expectErr(await act('foundPolis', LEADER, again), 'POLIS_ID_TAKEN');
    stand.expectNothingWritten();
  });

  it('закрыт ли, когда и почему — в полисе, у вложенного и в списке; у открытого поля нет', async () => {
    const closed = { at: T0, basis };
    const team = expectOk(await act('getPolis', LEADER, { polisId: TEAM }));
    expect(team).toMatchObject({ closed });

    const parent = expectOk(await act('getPolis', LEADER, { polisId: POLIS }));
    expect(parent).toMatchObject({ inside: [{ polisId: TEAM, closed }] });
    expect((parent as { closed?: object }).closed).toBeUndefined();

    const list = expectOk(await act('listPolises', LEADER, {})) as object[];
    expect(list).toHaveLength(2);
    expect(list).toContainEqual(
      expect.objectContaining({ polisId: TEAM, closed }),
    );
    expect(list).toContainEqual(
      expect.objectContaining({ polisId: POLIS, closed: undefined }),
    );
  });

  it('основание закрытия исправил тот, кто закрыл: новое — и в полисе', async () => {
    const said = { polisId: TEAM, record: CLOSED_RECORD, basis: 'Сайт сдан' };
    expectErr(await act('correctBasis', LEADER, said), 'ACCESS_DENIED');
    expectOk(await act('correctBasis', MARAT, said));
    const { closed } = stand.repo.restoredOrThrow(TEAM).details();
    expect(closed).toEqual({ at: T0, basis: 'Сайт сдан' });
    expect(stand.ctx.published).toMatchObject([
      { payload: { at: T1, was: { text: basis } } },
    ]);
  });
});
