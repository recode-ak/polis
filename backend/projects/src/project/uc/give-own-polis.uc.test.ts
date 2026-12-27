import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef } from '@polis/domain/polis/contract';
import {
  type Caller,
  GuestCaller,
  type Identified,
  SystemCaller,
} from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { AssignManagerUc } from './assign-manager.uc';
import { GiveOwnPolisUc } from './give-own-polis.uc';
import {
  ALIEN,
  as,
  fromApp,
  GULNARA,
  LEADER,
  MARAT,
  noText,
  OLEG,
  POLIS,
  PROJECT,
  ProjectUcStand,
  polisAnswer,
  T0,
  T1,
  TEAM,
  VERA,
} from './project-uc.fixture';
import { StartStageUc } from './start-stage.uc';

const reason = 'Выросла, нужна своя команда';
const VALID = { projectId: PROJECT, ownPolisId: TEAM, reason };

let stand: ProjectUcStand;
let uc: GiveOwnPolisUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new GiveOwnPolisUc(stand.deps, stand.module);
  // Цель в u7-dev ведёт Вера; команду — посторонний для компании.
  stand.team(ALIEN, 'project', POLIS, { organizers: [ALIEN, VERA] });
  stand.seed('started');
});

const act = (
  input: object = {},
  caller: Caller<Identified> = as(MARAT),
  app?: string,
) => uc.handle({ ...VALID, ...input }, caller, fromApp(app));

const nameAcceptor = (acceptorId: string) =>
  stand.given((project) =>
    project.assignAcceptor({ acceptorId, reason }, LEADER, T0),
  );

describe('GiveOwnPolisUc', () => {
  it('цель стала проектом: руководитель — из полиса; запись — кто, какой полис, почему', async () => {
    expect(expectOk(await act())).toEqual({});

    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.ownPolisId).toBe(TEAM);
    expect(project.isManagedBy(VERA)).toBe(false);
    expect(project.details().stages).toMatchObject([{ state: 'started' }]);
    expect(stand.recorded()).toMatchObject([
      {
        ...{ kind: 'ownPolisGiven', at: T1, by: MARAT, reason },
        ownPolis: { polisId: TEAM, name: 'Команда' },
        ...{ managerId: ALIEN, was: { managerId: VERA } },
      },
    ]);
  });

  it('дальше управляет его полис: организатор компании — уже нет, прежний руководитель без места там — тоже', async () => {
    stand.team(ALIEN, 'project', POLIS, { organizers: [ALIEN] });
    expectOk(await act());
    const start = new StartStageUc(stand.deps, stand.module);
    const stage = { projectId: PROJECT, stage: 1 };

    for (const by of [LEADER, MARAT, VERA]) {
      expectErr(await start.handle(stage, as(by), fromApp()), 'ACCESS_DENIED');
    }
    const led = await start.handle(stage, as(ALIEN), fromApp());
    expectErr(led, 'PROJECT_STAGE_WRONG_STATE');
    const change = { projectId: PROJECT, managerId: OLEG, reason };
    const assign = new AssignManagerUc(stand.deps, stand.module);
    const res = await assign.handle(change, as(ALIEN), fromApp());
    expectErr(res, 'PROJECT_HAS_OWN_POLIS');
  });

  it('повтор: давший слышит «уже проект» с полисом, хоть прав в нём и нет; записи одна', async () => {
    expectOk(await act());
    for (const input of [{}, { ownPolisId: testUuid('next-team') }]) {
      const res = await act(input);
      expect(expectErr(res, 'PROJECT_HAS_OWN_POLIS').payload).toEqual({
        ownPolisId: TEAM,
      });
    }
    expect(stand.recorded()).toHaveLength(1);
  });

  it('повтор важнее хозяина места: им дело уже не распоряжается', async () => {
    expectOk(await act());
    stand.owners = { [POLIS]: 'open-school' };
    expectErr(await act({}, as(MARAT), 'u7-dev'), 'PROJECT_HAS_OWN_POLIS');
  });

  it('руководитель цели, член, организатор только даваемого, гость, без человека — ACCESS_DENIED', async () => {
    const guest = new GuestCaller<Identified>();
    expectErr(await act({}, guest), 'UNAUTHORIZED');
    const alone = new SystemCaller<Identified>({
      ...{ module: 'lessons', kind: 'job', name: 'endSilent' },
    });
    for (const caller of [as(VERA), as(OLEG), as(ALIEN), alone]) {
      expectErr(await act({}, caller), 'ACCESS_DENIED');
    }
    stand.expectNothingWritten();
  });

  it('хозяина спрашивают у места, а не у даваемого полиса', async () => {
    stand.owners = { [POLIS]: 'open-school', [TEAM]: 'u7-dev' };
    const res = await act({}, as(MARAT), 'u7-dev');
    expect(expectErr(res, 'POLIS_OWNER_APP_OTHER').payload).toEqual({
      ownerApp: 'open-school',
    });
    stand.expectNothingWritten();
    expectOk(await act({}, as(MARAT), 'open-school'));
  });

  it('полис глубже, не того вида или занят закрытым делом — отказ, цель прежняя', async () => {
    stand.team(ALIEN, 'project', testUuid('dep'));
    expectErr(await act(), 'PROJECT_OWN_POLIS_WRONG_PLACE');
    stand.team(ALIEN, 'department');
    expectErr(await act(), 'PROJECT_OWN_POLIS_WRONG_KIND');
    stand.team(ALIEN);
    const other = stand.seedOther({ ownPolisId: TEAM }, (project) =>
      project.cancel(reason, LEADER, T0),
    );
    const busy = expectErr(await act(), 'PROJECT_OWN_POLIS_BUSY');
    expect(busy.payload).toEqual({ projectId: other.uuid });
    stand.expectNothingWritten();
  });

  it('полиса нет — «стоит не здесь», и когда назван принимающий', async () => {
    nameAcceptor(MARAT);
    const ownPolisId = testUuid('missing');
    const res = await act({ ownPolisId });
    expect(expectErr(res, 'PROJECT_OWN_POLIS_WRONG_PLACE').payload).toEqual({
      ownPolisId,
    });
  });

  it('цель внутри проекта, а не компании: управляет ею тот полис', async () => {
    const place = { polisId: testUuid('flow'), name: 'Поток' };
    const own = { polisId: TEAM, name: 'Команда', kind: 'project' };
    const inside = [
      { ...own, parentId: place.polisId, leader: { personId: ALIEN } },
    ];
    stand.polis.answer(GetPolisUcDef, (input) => {
      expect(input).toEqual({ polisId: place.polisId });
      return polisAnswer(place, [OLEG, VERA], [OLEG], inside);
    });
    const goal = stand.seedOther({ polisId: place.polisId });

    expectOk(await act({ projectId: goal.uuid }, as(OLEG)));

    expect(stand.repo.restoredOrThrow(goal.uuid).ownPolisId).toBe(TEAM);
  });

  it.each([
    ['организатор нового полиса', VERA, {}, VERA],
    ['его нынешний участник', GULNARA, { [TEAM]: [GULNARA] }, GULNARA],
    ['просто член его', OLEG, {}, undefined],
    ['организатор только компании', LEADER, {}, undefined],
    ['организатор соседнего полиса, а не даваемого', MARAT, {}, undefined],
    ['участник только компании', GULNARA, { [POLIS]: [GULNARA] }, undefined],
  ])('принимающий — %s', async (_, acceptorId, people, stays) => {
    stand.participants(people);
    nameAcceptor(acceptorId);

    expectOk(await act());

    expect(stand.repo.restoredOrThrow(PROJECT).acceptorId).toBe(stays);
    const [record] = stand.recorded();
    if (stays) expect(record).not.toHaveProperty('acceptorId');
    else {
      expect(record).toMatchObject({ acceptorId: null, was: { acceptorId } });
    }
  });

  it('цель закрыта — PROJECT_CLOSED', async () => {
    stand.given((project) => project.stop(reason, LEADER, T0));
    expectErr(await act(), 'PROJECT_CLOSED');
    stand.expectNothingWritten();
  });

  it('проекта нет, причина пустая или не названа — отказ', async () => {
    const projectId = testUuid('missing');
    expectErr(await act({ projectId }), 'PROJECT_NOT_FOUND');
    const blank = expectErr(await act({ reason: ' ' }), 'INPUT_VALIDATION');
    expect(blank.payload.issues).toEqual([noText('reason')]);
    const unsaid = expectErr(
      await act({ reason: undefined }),
      'INPUT_VALIDATION',
    );
    expect(unsaid.payload.issues).toMatchObject([{ path: 'reason' }]);
    stand.expectNothingWritten();
  });
});
