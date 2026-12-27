import { beforeEach, describe, expect, it } from 'bun:test';
import { type PolisAr, PolisModuleDef } from '@polis/domain/polis';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import {
  type Caller,
  GuestCaller,
  type Identified,
  SystemCaller,
} from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { createPolisModule } from '../../polis.module';
import {
  as,
  DANA,
  fromApp,
  LEADER,
  OLEG,
  POLIS,
  PolisUcStand,
  T0,
  T1,
  VERA,
} from './polis-uc.fixture';

// Полис ведёт названное приложение: кто ещё может его менять — по каждой
// команде модуля, и что приложение делает само, без человека.

const OWNER = 'open-school';
const NEW = testUuid('saule');
const ERMEK = testUuid('ermek');
const PERIOD = testUuid('p1');
const why = '30 дней без занятий';
/** Назначение хозяина — последняя запись перед командой, её автор — Нурболат. */
const OWNER_RECORD = 10;

type Before = (polis: PolisAr) => unknown;

/** Входят во вложенный: Вера его не ведёт, а хозяин у него такой же. */
function seedTeam(parent: PolisAr): void {
  const team = stand.seedInside('поток', 'project');
  const { ownerApp } = parent.details();
  if (ownerApp !== undefined) {
    expectOk(team.setOwnerApp({ ownerApp, basis: why }, LEADER, T0));
  }
  stand.repo.seed(team.snapshot());
}

/** Вход каждой команды: от кого, что; что сделать до неё. Все проходят. */
const LED: Readonly<Record<string, readonly [string, object, Before?]>> = {
  foundPolis: [
    LEADER,
    {
      ...{ polisId: undefined, parentId: POLIS, kind: 'project' },
      ...{ name: 'Поток', leaderId: VERA, basis: why },
    },
  ],
  renamePolis: [LEADER, { name: 'Другая' }],
  describePolis: [LEADER, { description: 'Дело' }],
  setVoicePath: [LEADER, { text: 'Сдать стадию.' }],
  acceptMember: [LEADER, { personId: NEW, voice: true, basis: why }],
  grantVoice: [LEADER, { personId: DANA, basis: why }],
  revokeVoice: [LEADER, { personId: OLEG, basis: why }],
  excludeMember: [LEADER, { personId: OLEG, basis: why }],
  addOrganizer: [LEADER, { personId: OLEG, basis: why }],
  removeOrganizer: [LEADER, { personId: VERA, basis: why }],
  enterPolis: [VERA, { polisId: testUuid('поток'), basis: why }, seedTeam],
  changeLeader: [LEADER, { personId: VERA, basis: why }],
  openEnrollment: [LEADER, {}, (polis) => polis.closeEnrollment(LEADER, T0)],
  closeEnrollment: [LEADER, {}],
  joinPolis: [NEW, {}],
  addParticipant: [LEADER, { personId: NEW }],
  endParticipation: [LEADER, { personId: ERMEK, basis: why }],
  setOutcome: [LEADER, { personId: ERMEK, outcome: 'Прошёл' }],
};
/** Хозяина не спрашивают: человек уходит и правит свои слова откуда угодно. */
const FREE: typeof LED = {
  leavePolis: [OLEG, {}],
  leaveParticipation: [ERMEK, {}],
  correctBasis: [LEADER, { record: OWNER_RECORD, basis: 'иначе' }],
  setOwnerApp: [LEADER, { ownerApp: 'u7-dev', basis: why }],
};

let stand: PolisUcStand;
beforeEach(() => {
  stand = new PolisUcStand();
  stand.know({ [NEW]: 'Сауле', [LEADER]: 'Нурболат', [VERA]: 'Вера' });
});

/** Компания с Даной, набор открыт, Ермек — участник; хозяин — если назван. */
async function seed(ownerApp?: string, before?: Before): Promise<void> {
  const polis = stand.seedWithDana();
  expectOk(polis.openEnrollment(LEADER, T0));
  const ermek = { personId: ERMEK, periodId: PERIOD, basis: 'оплатил' };
  expectOk(polis.addParticipant(ermek, LEADER, T0));
  if (ownerApp !== undefined) {
    expectOk(polis.setOwnerApp({ ownerApp, basis: 'там' }, LEADER, T0));
  }
  before?.(polis);
  await stand.events.put(
    polis.pullEvents().map((event) => ({
      ...event,
      eventId: crypto.randomUUID(),
      aggregateId: POLIS,
    })),
  );
  stand.repo.seed(polis.snapshot());
}

const act = (
  uc: string,
  input: object,
  caller: Caller<Identified>,
  app?: string,
) =>
  createPolisModule(stand.deps).dispatch(
    { uc, input: { polisId: POLIS, ...input } } as never,
    caller,
    fromApp(app),
  );

describe('полис ведёт названное приложение', () => {
  it('команды — все, кроме регистрации и тех, что зовут «Проекты»', () => {
    const names = PolisModuleDef.useCases
      .filter(({ type }) => type === 'command')
      .map(({ name }) => String(name));
    const apart = ['registerPolis', 'closePolis', 'setPolisKind'];
    const said = [...apart, ...Object.keys(LED), ...Object.keys(FREE)];
    expect(names.sort()).toEqual(said.sort());
  });

  it.each(Object.entries(LED))(
    '%s: другое приложение и безымянное — отказ называет хозяина',
    async (uc, [by, input, before]) => {
      await seed(OWNER, before);
      for (const app of ['u7-dev', undefined]) {
        const res = await act(uc, input, as(by), app);
        const { payload } = expectErr(res, 'POLIS_OWNER_APP_OTHER');
        expect(payload).toEqual({ ownerApp: OWNER });
      }
      stand.expectNothingWritten();
    },
  );

  it.each(
    Object.entries(LED).flatMap(([uc, [by, input, before]]) =>
      [OWNER, 'cli'].map((app) => [uc, app, by, input, before] as const),
    ),
  )('%s: %s — можно', async (uc, app, by, input, before) => {
    await seed(OWNER, before);
    expectOk(await act(uc, input, as(by), app));
    expect(stand.ctx.published.length).toBeGreaterThan(0);
  });

  it.each(
    Object.entries(LED).flatMap(([uc, [by, input, before]]) =>
      ['u7-dev', undefined].map((app) => [uc, app, by, input, before] as const),
    ),
  )('%s: хозяин не назван, приложение %s — можно', async (uc, app, ...of) => {
    const [by, input, before] = of;
    await seed(undefined, before);
    expectOk(await act(uc, input, as(by), app));
  });

  it.each(Object.entries(FREE))(
    '%s: можно из любого приложения',
    async (uc, [by, input]) => {
      for (const app of ['u7-dev', undefined]) {
        await seed(OWNER);
        expectOk(await act(uc, input, as(by), app));
      }
    },
  );

  it('право считают раньше хозяина, «id занят» — тоже', async () => {
    await seed(OWNER);
    const renamed = await act('renamePolis', { name: 'Моя' }, as(OLEG), 'shop');
    expectErr(renamed, 'ACCESS_DENIED');
    const [by, input] = LED.foundPolis ?? [LEADER, {}];
    const again = { ...input, polisId: POLIS };
    const repeated = await act('foundPolis', again, as(by), 'shop');
    expectErr(repeated, 'POLIS_ID_TAKEN');
  });

  it.each(['foundPolis', 'renamePolis'])(
    '%s: чужой и занятое имя — отказ называет хозяина, а не имя',
    async (uc) => {
      await seed(OWNER);
      // Имя сверяют с соседями: у компании и у полиса внутри они разные.
      stand.seed('Занято', testUuid('taken'));
      stand.seedInside('Занято', 'project');
      const [by, input] = LED[uc] ?? [LEADER, {}];
      const taken = { ...input, name: 'Занято' };
      const res = await act(uc, taken, as(by), 'u7-dev');
      expectErr(res, 'POLIS_OWNER_APP_OTHER');
      expectErr(await act(uc, taken, as(by), OWNER), 'POLIS_NAME_TAKEN');
    },
  );
});

const nobody = new SystemCaller<Identified>({
  ...{ module: 'lessons', kind: 'job', name: 'endSilent' },
});
const guest = new GuestCaller<Identified>();
/** Гость, за которого действует операция приложения. */
const guestBehind = new SystemCaller<Identified>(
  { module: 'lessons', kind: 'useCase', name: 'getLessons' },
  guest,
);

/** Что приложение делает само — всегда с причиной. */
const ALONE: Readonly<Record<string, object>> = {
  addParticipant: { personId: NEW, basis: why },
  endParticipation: { personId: ERMEK, basis: why },
  setOutcome: { personId: ERMEK, outcome: 'Не закончил', basis: why },
};

describe('приложение без человека', () => {
  it.each(Object.entries(ALONE))(
    '%s: хозяин, с причиной, — запись от имени приложения',
    async (uc, input) => {
      await seed(OWNER);
      expectOk(await act(uc, input, nobody, OWNER));
      const [event] = stand.ctx.published;
      expect(stand.ctx.published).toHaveLength(1);
      expect(event?.payload).toMatchObject({ app: OWNER, basis: why, at: T1 });
      expect(event?.payload).not.toHaveProperty('by');
    },
  );

  it.each(Object.entries(ALONE))(
    '%s: не хозяин, без имени, команда polis, гость — ACCESS_DENIED со следующим шагом',
    async (uc, input) => {
      await seed(OWNER);
      for (const [caller, app] of [
        [nobody, 'u7-dev'],
        [nobody, undefined],
        [nobody, 'cli'],
        [guestBehind, OWNER],
      ] as const) {
        expectErr(await act(uc, input, caller, app), 'ACCESS_DENIED');
      }
      const res = await act(uc, input, nobody, 'u7-dev');
      expect(expectErr(res, 'ACCESS_DENIED').payload).toEqual({
        rule: 'ownerAlone',
        denyMessage:
          'Без человека это может только приложение, которое ведёт полис: сделай это из него или от имени организатора.',
      });
      stand.expectNothingWritten();
    },
  );

  it.each(Object.entries(ALONE))(
    '%s: хозяин не назван — ACCESS_DENIED, как бы приложение ни звалось',
    async (uc, input) => {
      await seed();
      for (const app of [OWNER, undefined]) {
        expectErr(await act(uc, input, nobody, app), 'ACCESS_DENIED');
      }
      stand.expectNothingWritten();
    },
  );

  it.each(['addParticipant', 'setOutcome'])(
    '%s: без причины — отказ; человеку она по-прежнему не нужна',
    async (uc) => {
      await seed(OWNER);
      const input = { ...ALONE[uc], basis: undefined };
      const res = await act(uc, input, nobody, OWNER);
      expectErr(res, 'POLIS_BASIS_REQUIRED');
      stand.expectNothingWritten();
      expectOk(await act(uc, input, as(LEADER), OWNER));
    },
  );

  it('прочие команды без человека не может и хозяин', async () => {
    const others = Object.entries({ ...LED, ...FREE }).filter(
      // Хозяина называет только команда polis: приложению она не отвечает.
      ([uc]) => !(uc in ALONE) && uc !== 'setOwnerApp',
    );
    for (const [uc, [, input, before]] of others) {
      await seed(OWNER, before);
      const res = await act(uc, input, nobody, OWNER);
      expect([uc, res.ok ? 'ok' : res.error.code]).toEqual([
        uc,
        'ACCESS_DENIED',
      ]);
    }
    stand.expectNothingWritten();
  });

  it('автор итога — приложение: в ответе app, людей о нём не спрашивают; за человеком — снова by', async () => {
    await seed(OWNER);
    expectOk(await act('setOutcome', ALONE.setOutcome ?? {}, nobody, OWNER));
    const asked: string[][] = [];
    stand.users.answer(GetUsersByIdsUcDef, ({ userIds }) => {
      asked.push(userIds);
      return { ok: true, value: { users: [], unavailable: [] } } as never;
    });

    const outcomeNow = async () => {
      const answer = expectOk(await act('getParticipants', {}, guest));
      const said = answer as { participants: { outcome?: object }[] };
      return JSON.parse(JSON.stringify(said.participants.at(0)?.outcome));
    };

    expect(await outcomeNow()).toEqual({
      ...{ text: 'Не закончил', at: T1, app: OWNER },
    });
    expect(asked).toEqual([[ERMEK]]);

    const passed = { personId: ERMEK, outcome: 'Прошёл' };
    expectOk(await act('setOutcome', passed, as(LEADER), OWNER));
    expect(await outcomeNow()).toEqual({
      ...{ text: 'Прошёл', at: T1, by: { personId: LEADER } },
    });
  });
});
