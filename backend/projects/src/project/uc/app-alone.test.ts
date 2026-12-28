import { beforeEach, describe, expect, it } from 'bun:test';
import {
  type Caller,
  GuestCaller,
  type Identified,
  SystemCaller,
} from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { createProjectsModule } from '../../projects.module';
import { AppTaskUcStand } from '../../task/uc/app-task-uc.fixture';
import {
  as,
  fromApp,
  GULNARA,
  MARAT,
  OLEG,
  POLIS,
  PROJECT,
  T1,
  TEAM,
  VERA,
} from './project-uc.fixture';

// Цель ведёт само приложение, без человека: завести, выполнить, остановить.

const OWNER = 'open-school';
const job = { module: 'lessons', kind: 'job', name: 'endLesson' } as const;
const nobody = new SystemCaller<Identified>(job);
/** Гость, за которого действует операция приложения. */
const guestBehind = new SystemCaller<Identified>(
  job,
  new GuestCaller<Identified>(),
);
const reason = 'Ушёл из школы';
const words = 'Проект сдан';
const goal = { polisId: POLIS, name: 'Сайт — Вера', result: 'Работает' };

const ALONE: Readonly<Record<string, object>> = {
  createProject: { ...goal, managerId: VERA },
  completeProject: { projectId: PROJECT, words },
  stopProject: { projectId: PROJECT, reason },
};

let stand: AppTaskUcStand;
beforeEach(() => {
  stand = new AppTaskUcStand();
  stand.participants({ [POLIS]: [GULNARA] });
  stand.owners = { [POLIS]: OWNER };
});

const act = (
  uc: string,
  input: object = ALONE[uc] ?? {},
  caller: Caller<Identified> = nobody,
  app: string | null = OWNER,
) =>
  createProjectsModule(stand.deps).dispatch(
    { uc, input } as never,
    caller,
    fromApp(app ?? undefined),
  );
/** Отказ права: кто именно не вправе и что делать. */
const DENIED = {
  rule: 'ownerAlone',
  denyMessage:
    'Без человека это может только приложение, которое ведёт полис, и только с целью: сделай это из него или от имени того, кто вправе.',
};

describe('цель ведёт само приложение', () => {
  it.each(Object.entries(ALONE))(
    '%s: хозяин — можно; автор — он, человека нет',
    async (uc, input) => {
      stand.seed('accepted');
      expectOk(await act(uc, input));
      const [event] = stand.ctx.published;
      expect(event?.payload).toMatchObject({ app: OWNER, at: T1 });
      expect(event?.payload).not.toHaveProperty('by');
    },
  );

  // Весть та же, что от человека: приложению она приходит и о своём закрытии.
  it('закрыло само — весть о закрытии ему же; завело — вести нет', async () => {
    expectOk(await act('createProject'));
    expect(stand.told()).toEqual([]);
    for (const [uc, outcome] of [
      ['completeProject', 'completed'],
      ['stopProject', 'stopped'],
    ] as const) {
      stand.seed('accepted');
      expectOk(await act(uc));
      const about = { projectId: PROJECT, polisId: POLIS, app: OWNER };
      expect(stand.told()).toEqual([{ kind: 'closed', ...about, outcome }]);
    }
  });

  it.each(Object.entries(ALONE))(
    '%s: не хозяин, без имени, команда polis, гость, хозяин не назван — ACCESS_DENIED',
    async (uc, input) => {
      stand.seed('accepted');
      for (const app of ['u7-dev', null, 'cli']) {
        const res = await act(uc, input, nobody, app);
        expect(expectErr(res, 'ACCESS_DENIED').payload).toEqual(DENIED);
      }
      expectErr(await act(uc, input, guestBehind), 'ACCESS_DENIED');
      stand.owners = {};
      expectErr(await act(uc, input), 'ACCESS_DENIED');
      stand.expectNothingWritten();
    },
  );

  it.each(Object.entries(ALONE))(
    '%s: за вызовом человек — решает его право, а не хозяин',
    async (uc, input) => {
      stand.seed('accepted');
      const behind = (uuid: string) =>
        new SystemCaller<Identified>(job, as(uuid));
      expectErr(await act(uc, input, behind(OLEG)), 'ACCESS_DENIED');
      stand.expectNothingWritten();
      expectOk(await act(uc, input, behind(MARAT)));
      expect(stand.ctx.published[0]?.payload).toMatchObject({ by: MARAT });
    },
  );

  it('проект со своим полисом — ACCESS_DENIED: он переводит людей', async () => {
    stand.team();
    stand.owners = { [POLIS]: OWNER, [TEAM]: OWNER };
    const own = await act('createProject', { ...goal, ownPolisId: TEAM });
    expect(expectErr(own, 'ACCESS_DENIED').payload).toEqual(DENIED);
    stand.participants({});
    stand.seed('accepted', { ownPolisId: TEAM });
    for (const uc of ['completeProject', 'stopProject']) {
      expect(expectErr(await act(uc), 'ACCESS_DENIED').payload).toEqual(DENIED);
    }
    stand.expectNothingWritten();
  });

  it('назван принимающий, и ушедший тоже, — приложению не мешает', async () => {
    for (const acceptorId of [GULNARA, testUuid('ушедший')]) {
      const project = stand.seed('accepted');
      const named = { acceptorId, reason: 'Примет' };
      expectOk(project.assignAcceptor(named, MARAT, T1));
      stand.repo.seed(project.snapshot());
      expectErr(
        await act('completeProject', undefined, as(MARAT)),
        'ACCESS_DENIED',
      );
      expectOk(await act('completeProject'));
    }
  });

  it('остальные правила те же', async () => {
    const { name } = stand.seed('next').snapshot();
    const project = { projectId: PROJECT, name };
    const said = { ...goal, managerId: VERA };
    expectErr(
      await act('createProject', { ...said, name }),
      'PROJECT_NAME_TAKEN',
    );
    const alien = { ...said, managerId: testUuid('чужой') };
    expectErr(await act('createProject', alien), 'PROJECT_MANAGER_NOT_MEMBER');
    const again = { ...said, projectId: PROJECT };
    expectErr(await act('createProject', again), 'PROJECT_ID_TAKEN');
    expectErr(await act('completeProject'), 'PROJECT_STAGES_NOT_ACCEPTED');
    stand.seedApp({ goal: project });
    expectErr(await act('stopProject'), 'PROJECT_INSIDE_OPEN');
    stand.shut.add(POLIS);
    expectErr(await act('createProject'), 'POLIS_CLOSED');
    stand.expectNothingWritten();
  });

  it('в ответах у closed — app вместо by, людей о нём не спрашивают', async () => {
    stand.seed('accepted');
    expectOk(await act('completeProject'));
    const guest = new GuestCaller<Identified>();
    const project = await act('getProject', { projectId: PROJECT }, guest);
    const list = await act('listProjects', { polisId: POLIS }, guest);
    const [row] = expectOk(list) as unknown as { closed: object }[];
    const { closed } = expectOk(project) as unknown as { closed: object };
    const said = { at: T1, app: OWNER, words: { text: words, at: T1 } };
    for (const shown of [closed, row?.closed]) {
      expect(JSON.parse(JSON.stringify(shown))).toEqual(said);
    }
  });
});
