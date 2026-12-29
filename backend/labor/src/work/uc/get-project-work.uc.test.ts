import { beforeEach, describe, expect, it } from 'bun:test';
import {
  ArtifactsModuleDef,
  GetLiveWorkUcDef,
} from '@polis/domain/artifacts/contract';
import { LaborModuleDef } from '@polis/domain/labor';
import {
  GetProjectUcDef,
  ListDealsUcDef,
  ProjectErrors,
  ProjectsModuleDef,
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
import { ANN, PROJECT, T0, workRow } from '../work.fixture';
import { WorkRepoFake } from '../work.repo.fake';
import { GetProjectWorkUc } from './get-project-work.uc';

// Счёт времени и темы держит домен; здесь — что загружено, у кого спрошено и
// как собран ответ.

const MINUTE = 60_000;
const OLEG = testUuid('oleg');
const VERA = testUuid('vera');
const OTHER = testUuid('other');
const POLIS = testUuid('polis');
const said = (minute: number) => ({
  startedAt: T0 + minute * MINUTE,
  endedAt: T0 + (minute + 1) * MINUTE,
  reply: 'human' as const,
});

let repo: WorkRepoFake;
let projects: StubFacade<typeof ProjectsModuleDef>;
let users: StubFacade<typeof UserModuleDef>;
let artifacts: StubFacade<typeof ArtifactsModuleDef>;
beforeEach(() => {
  repo = new WorkRepoFake().seed(
    workRow('a', 0, { turns: [said(0)], stage: 2 }),
    workRow('b', 0, { turns: [said(60)], personId: OLEG }),
    workRow('c', 0, { turns: [said(5)], projectId: OTHER }),
    workRow('d', 0, { turns: [said(65)], projectId: OTHER }),
  );
  projects = new StubFacade(ProjectsModuleDef);
  projects.answer(
    GetProjectUcDef,
    () =>
      ok({
        polis: { polisId: POLIS },
        stages: [{ stage: 2, name: 'Часы' }],
        dropped: [],
      }) as never,
  );
  users = new StubFacade(UserModuleDef);
  users.answer(
    GetUsersByIdsUcDef,
    () =>
      ok({ users: [{ uuid: ANN, name: 'Анна' }], unavailable: [] }) as never,
  );
  artifacts = new StubFacade(ArtifactsModuleDef);
  artifacts.answer(GetLiveWorkUcDef, () => ok({ running: false }));
});

const ask = (input: object = {}, at?: number) =>
  new GetProjectWorkUc(
    {
      app: testAppContext({ at }).app,
      facades: new ModuleFacades([projects, users, artifacts]),
      workRepo: repo,
    },
    LaborModuleDef,
  ).handle(
    { projectId: PROJECT, ...input } as never,
    new GuestCaller(),
    TEST_TRACE,
  );

describe('GetProjectWorkUc', () => {
  it('гость видит сводку: темы со стадией, время — и общее с другим проектом, — людей', async () => {
    expect(expectOk(await ask())).toEqual({
      running: false,
      movedAt: T0 + 61 * MINUTE,
      topics: [
        {
          topic: 'Вход',
          works: [
            {
              workId: testUuid('b'),
              endedAt: T0 + 61 * MINUTE,
              phrase: 'сделано b',
            },
            {
              workId: testUuid('a'),
              endedAt: T0 + MINUTE,
              phrase: 'сделано a',
              stage: { stage: 2, name: 'Часы' },
            },
          ],
        },
      ],
      time: {
        human: 30 * MINUTE,
        replies: 2,
        remote: 0,
        shared: 10 * MINUTE,
        agents: 0,
      },
      people: [{ personId: OLEG }, { personId: ANN, name: 'Анна' }],
      late: 0,
    });
  });

  it('промежуток: время — и записи, что кончилась раньше; движение — вне его тоже', async () => {
    const early = expectOk(
      await ask({ from: T0 + 10 * MINUTE, to: T0 + 60 * MINUTE }),
    );
    expect(early.topics).toEqual([]);
    expect(early.time.human).toBe(5 * MINUTE);
    expect(early.movedAt).toBe(T0 + 61 * MINUTE);
    const none = expectOk(await ask({ to: T0 }));
    expect([none.topics, none.people]).toEqual([[], []]);
    expect(none.movedAt).toBe(T0 + 61 * MINUTE);
  });

  it('идёт и ждёт — из «Артефактов»; движение — самое позднее из двух', async () => {
    const waiting = { sessions: 2, since: T0 };
    const live = (movedAt: number) => {
      artifacts.answer(GetLiveWorkUcDef, () =>
        ok({ running: true, movedAt, waiting }),
      );
    };
    live(T0 + 90 * MINUTE);
    const res = expectOk(await ask());
    expect(res).toMatchObject({ running: true, waiting });
    expect(res.movedAt).toBe(T0 + 90 * MINUTE);
    live(T0);
    expect(expectOk(await ask()).movedAt).toBe(T0 + 61 * MINUTE);
    expect(artifacts.received[0]?.input).toEqual({ projectIds: [PROJECT] });
    repo = new WorkRepoFake();
    expect(expectOk(await ask()).movedAt).toBe(T0);
  });

  it('идёт и по записанному: 15 минут от конца последней работы', async () => {
    const running = async (ms: number) =>
      expectOk(await ask({}, T0 + 61 * MINUTE + ms)).running;
    expect(await running(4 * MINUTE)).toBe(true);
    expect(await running(15 * MINUTE)).toBe(true);
    expect(await running(15 * MINUTE + 1)).toBe(false);
    // Часы машины человека спешат на минуту.
    expect(await running(-MINUTE)).toBe(true);
  });

  it('записей ещё нет — пусто, движения нет', async () => {
    repo = new WorkRepoFake();
    const res = expectOk(await ask());
    expect([res.topics, res.time.human, res.people]).toEqual([[], 0, []]);
    expect(res.movedAt).toBeUndefined();
  });

  it('проекта нет — отказ «Проектов» как есть; люди молчат — без имён; «Артефакты» — отказ', async () => {
    users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'user' }),
    );
    expect(expectOk(await ask()).people[1]).toEqual({ personId: ANN });
    artifacts.answer(GetLiveWorkUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await ask(), 'SERVER_INTERNAL');
    projects.answer(GetProjectUcDef, ({ projectId }) =>
      ProjectErrors.NOT_FOUND.err({ projectId }),
    );
    expectErr(await ask(), 'PROJECT_NOT_FOUND');
  });

  describe('nested: вместе с работой внутри', () => {
    const inside = testUuid('inside');
    const deeper = testUuid('deeper');
    beforeEach(() => {
      projects.answer(
        ListDealsUcDef,
        () =>
          ok([
            { projectId: PROJECT },
            { projectId: inside, goalId: PROJECT },
            { projectId: deeper, goalId: inside },
            { projectId: OTHER },
          ]) as never,
      );
      repo.seed(
        workRow('e', 0, { turns: [said(62)], projectId: inside }),
        workRow('f', 0, { turns: [said(120)], projectId: deeper }),
      );
    });

    it('записи на любой глубине, у каждой — её цель; общее — только с делами снаружи', async () => {
      const res = expectOk(await ask({ nested: true }));
      const works = res.topics.flatMap((topic) => topic.works);
      expect(works.map(({ workId, projectId }) => [workId, projectId])).toEqual(
        [
          [testUuid('f'), deeper],
          [testUuid('e'), inside],
          [testUuid('b'), PROJECT],
          [testUuid('a'), PROJECT],
        ],
      );
      expect(works.at(-1)?.stage).toEqual({ stage: 2, name: 'Часы' });
      expect(res.movedAt).toBe(T0 + 121 * MINUTE);
      // Анна: 0–15, 62–77 и 120–135; Олег: 60–75. В «другом» она в 5–20 и 65–80.
      expect(res.time).toMatchObject({
        human: 60 * MINUTE,
        replies: 4,
        shared: 22 * MINUTE,
      });
      expect(projects.received.at(-1)?.input).toEqual({ polisId: POLIS });
      expect(artifacts.received[0]?.input).toEqual({
        projectIds: [PROJECT, inside, deeper],
      });
    });

    it('работавший только внутри — среди людей; скрытое, позднее и ждущее — общим счётом', async () => {
      const waiting = { sessions: 1, since: T0 };
      artifacts.answer(GetLiveWorkUcDef, () => ok({ running: false, waiting }));
      repo.seed(
        workRow('g', 0, {
          ...{ turns: [said(64)], projectId: inside, personId: VERA },
          ...{ createdAt: T0 + 200 * MINUTE, hiddenAt: T0 + 210 * MINUTE },
          text: undefined,
        }),
      );
      const to = T0 + 200 * MINUTE;
      const own = expectOk(await ask({ to }));
      expect(own.people).not.toContainEqual({ personId: VERA });
      expect([own.hidden, own.late]).toEqual([undefined, 0]);
      const res = expectOk(await ask({ to, nested: true }));
      expect(res.people).toContainEqual({ personId: VERA });
      expect(res.hidden?.works).toBe(1);
      expect([res.late, res.waiting]).toEqual([1, waiting]);
    });

    it('не просили — внутренней работы нет, projectId нет, дерево не спрошено; вложенная — тоже «другое дело»', async () => {
      const res = expectOk(await ask());
      const works = res.topics.flatMap((topic) => topic.works);
      expect(works.map(({ workId }) => workId)).toEqual([
        testUuid('b'),
        testUuid('a'),
      ]);
      expect(works.some((work) => 'projectId' in work)).toBe(false);
      expect(res.movedAt).toBe(T0 + 61 * MINUTE);
      expect(projects.received).toHaveLength(1);
    });

    it('«Проекты» не отдали дерево — отказ, а не неполная сводка', async () => {
      projects.answer(ListDealsUcDef, () => CoreErrors.SERVER_INTERNAL.err());
      expectErr(await ask({ nested: true }), 'SERVER_INTERNAL');
    });
  });
});
