import { describe, expect, it } from 'bun:test';
import { ok } from 'dmg-core';
import { expectErr, expectOk, testUuid } from 'dmg-core/testing';
import { TaskAr } from '../task/task.ar';
import { Acceptors, Company } from './company';
import { ProjectAr } from './project.ar';
import { ProjectRules } from './project.rules';

const VERA = testUuid('vera');
const OLEG = testUuid('oleg');
const MARAT = testUuid('marat');
const {
  agentInNested,
  byPerson,
  acceptorIsHere,
  idFree,
  insideClosed,
  managerIsMember,
  nameFree,
  noOwnPolis,
  ownPolisFree,
  ownPolisHere,
  ownPolisIsProject,
  polisOpen,
  sentByOwnerOrAgent,
  sentByPolisOwner,
} = ProjectRules.rules;

const project = (name: string) =>
  expectOk(
    ProjectAr.create(
      {
        uuid: testUuid(name),
        polisId: testUuid('polis'),
        name,
        result: 'Работает',
        managerId: VERA,
      },
      VERA,
      0,
    ),
  );

/** Имя берёт верхнее дело. */
const outerId = undefined;

describe('ProjectRules.nameFree', () => {
  const portal = project('Портал');
  const others = [project('open-polis'), portal];

  it('имени нет ни у кого', () => {
    expectOk(nameFree.check({ outerId, name: 'open-school', others }));
    expectOk(nameFree.check({ outerId, name: 'Портал', others: [] }));
    expectOk(nameFree.check({ outerId, name: undefined, others }));
  });

  it('прежнее имя и имя закрытого — заняты', () => {
    const renamed = project('Витрина');
    const change = { name: 'Касса', reason: 'так' };
    expectOk(renamed.changeDetails(change, VERA, 1));
    expectOk(renamed.stop('так', VERA, 2));
    for (const name of ['Витрина', 'Касса']) {
      const res = nameFree.check({ outerId, name, others: [renamed] });
      expectErr(res, 'PROJECT_NAME_TAKEN');
    }
  });

  it('имя стоит у другого, хоть в другом регистре, — PROJECT_NAME_TAKEN', () => {
    const res = nameFree.check({ outerId, name: 'пОРТАЛ', others });

    expect(expectErr(res, 'PROJECT_NAME_TAKEN').payload).toEqual({
      name: 'пОРТАЛ',
    });
  });
});

describe('ProjectRules.managerIsMember', () => {
  const company = new Company({
    members: [{ person: { personId: VERA }, since: 0, voice: false }],
  });

  it('член компании, и без голоса, — можно', () => {
    expectOk(managerIsMember.check({ managerId: VERA, company }));
  });

  it('руководителя не называли: его даёт свой полис — сверять некого', () => {
    expectOk(managerIsMember.check({ managerId: undefined, company }));
  });

  it('не член — PROJECT_MANAGER_NOT_MEMBER', () => {
    const res = managerIsMember.check({ managerId: OLEG, company });

    expect(expectErr(res, 'PROJECT_MANAGER_NOT_MEMBER').payload).toEqual({
      managerId: OLEG,
    });
  });
});

const POLIS = testUuid('polis');
const TEAM = testUuid('team');
/** Проект со своим полисом. */
const owning = expectOk(
  ProjectAr.create(
    {
      ...{ uuid: testUuid('deal'), polisId: POLIS, ownPolisId: TEAM },
      ...{ name: 'Заказ', result: 'Работает', managerId: VERA },
    },
    VERA,
    0,
  ),
);

describe('ProjectRules.idFree', () => {
  it('id не занят — можно', () => {
    const free = { same: undefined, recorded: false };
    expectOk(idFree.check({ ...free, projectId: undefined }));
    expectOk(idFree.check({ ...free, projectId: testUuid('deal') }));
  });

  it('проект с таким id есть — PROJECT_ID_TAKEN', () => {
    const projectId = owning.uuid;
    const res = idFree.check({ projectId, same: owning, recorded: false });
    const { payload } = expectErr(res, 'PROJECT_ID_TAKEN');
    expect(payload).toEqual({ projectId });
  });

  it('проекта с таким id нет, а записи есть — PROJECT_ID_TAKEN', () => {
    const projectId = POLIS;
    const res = idFree.check({ projectId, same: undefined, recorded: true });
    const { payload } = expectErr(res, 'PROJECT_ID_TAKEN');
    expect(payload).toEqual({ projectId });
  });
});

describe('ProjectRules: свой полис проекта', () => {
  const team = { polisId: TEAM, parentId: POLIS, kind: 'project' };
  const ctx = {
    ...{ polisId: POLIS, ownPolisId: TEAM as string | undefined },
    ...{ inside: [team], others: [project('open-polis')] },
  };

  it('полис-проект стоит там же, где дело, и свободен — можно; не назван — тоже', () => {
    const goal = { ...ctx, ownPolisId: undefined };
    for (const said of [ctx, goal, { ...goal, inside: [], others: [owning] }]) {
      expectOk(ownPolisHere.check(said));
      expectOk(ownPolisIsProject.check(said));
      expectOk(ownPolisFree.check(said));
    }
  });

  it.each([
    ['подразделение', 'department'],
    ['компания', 'company'],
  ])('%s — PROJECT_OWN_POLIS_WRONG_KIND', (_, kind) => {
    const res = ownPolisIsProject.check({
      ...ctx,
      inside: [
        { ...team, polisId: testUuid('other') },
        { ...team, kind },
      ],
    });
    const { payload } = expectErr(res, 'PROJECT_OWN_POLIS_WRONG_KIND');
    expect(payload).toEqual({ ownPolisId: TEAM });
  });

  it.each([
    ['полиса внутри нет', []],
    ['стоит глубже', [{ ...team, parentId: testUuid('school') }]],
    ['внутри стоит другой', [{ ...team, polisId: testUuid('other') }]],
  ])('%s — PROJECT_OWN_POLIS_WRONG_PLACE', (_, inside) => {
    const res = ownPolisHere.check({ ...ctx, inside });
    const { payload } = expectErr(res, 'PROJECT_OWN_POLIS_WRONG_PLACE');
    expect(payload).toEqual({ ownPolisId: TEAM });
  });

  it('у полиса уже есть проект — PROJECT_OWN_POLIS_BUSY называет его', () => {
    const others = [project('open-polis'), owning];
    const res = ownPolisFree.check({ ...ctx, others });
    const { payload } = expectErr(res, 'PROJECT_OWN_POLIS_BUSY');
    expect(payload).toEqual({ projectId: owning.uuid });
  });
});

describe('ProjectRules: полис сменил вид и снова проект', () => {
  /** Дело этого полиса, закрытое сменой вида; прежде звалось «Набор». */
  const past = ProjectAr.restore({ ...owning.snapshot(), name: 'Набор' });
  expectOk(past.changeDetails({ name: 'Школа' }, VERA, 1));
  expectOk(past.become('department', 'так', VERA, 2));
  const others = [project('open-polis'), past];

  it('прежнее дело не держит ни полиса, ни имён — и прошлых', () => {
    expectOk(ownPolisFree.check({ ownPolisId: TEAM, others }));
    for (const name of ['Школа', 'Набор']) {
      expectOk(nameFree.check({ outerId, name, ownPolisId: TEAM, others }));
    }
  });

  it('остальным его имена заняты: цели и проекту другого полиса', () => {
    for (const ownPolisId of [undefined, testUuid('shop')]) {
      const res = nameFree.check({
        outerId,
        name: 'Набор',
        ownPolisId,
        others,
      });
      expectErr(res, 'PROJECT_NAME_TAKEN');
    }
  });

  it.each([
    ['открытое', () => ok()],
    ['остановленное', (one: ProjectAr) => one.stop('так', VERA, 2)],
    ['отменённое', (one: ProjectAr) => one.cancel('так', VERA, 2)],
    ['выполненное', (one: ProjectAr) => one.complete(VERA, 2, 'Приняли')],
  ])('%s дело полиса держит и его, и имя', (_, end) => {
    const own = ProjectAr.restore(owning.snapshot());
    expectOk(end(own));
    const ctx = { ownPolisId: TEAM, others: [past, own] };
    const busy = expectErr(ownPolisFree.check(ctx), 'PROJECT_OWN_POLIS_BUSY');
    expect(busy.payload).toEqual({ projectId: own.uuid });
    const res = nameFree.check({ ...ctx, outerId, name: 'Заказ' });
    expectErr(res, 'PROJECT_NAME_TAKEN');
  });
});

describe('ProjectRules.noOwnPolis', () => {
  it('цель — можно; проект со своим полисом — PROJECT_HAS_OWN_POLIS', () => {
    expectOk(noOwnPolis.check({ project: project('open-polis') }));
    const res = noOwnPolis.check({ project: owning });
    const { payload } = expectErr(res, 'PROJECT_HAS_OWN_POLIS');
    expect(payload).toEqual({ ownPolisId: TEAM });
  });
});

describe('ProjectRules.acceptorIsHere', () => {
  const GULNARA = testUuid('gulnara');
  const DANA = testUuid('dana');
  const LEADER = testUuid('nurbolat');
  const company = new Company({
    members: [
      {
        person: { personId: LEADER },
        since: 0,
        voice: true,
        organizerSince: 0,
      },
      { person: { personId: OLEG }, since: 0, voice: true },
    ],
  });
  const acceptors = new Acceptors(company, [
    { person: { personId: GULNARA }, periods: [{ gone: {} }, {}] },
    { person: { personId: DANA }, periods: [{ gone: {} }] },
    { person: { personId: VERA }, periods: [] },
  ]);

  it('организатор, нынешний участник — можно; снять — всегда', () => {
    for (const acceptorId of [LEADER, GULNARA, null]) {
      expectOk(acceptorIsHere.check({ acceptorId, acceptors }));
    }
  });

  it('член без группы, ушедший, без периодов и посторонний — PROJECT_ACCEPTOR_NOT_IN_POLIS', () => {
    for (const acceptorId of [OLEG, DANA, VERA, testUuid('stranger')]) {
      const { payload } = expectErr(
        acceptorIsHere.check({ acceptorId, acceptors }),
        'PROJECT_ACCEPTOR_NOT_IN_POLIS',
      );
      expect(payload).toEqual({ acceptorId });
    }
  });
});

describe('ProjectRules.polisOpen', () => {
  const people = { members: [] };

  it('открыт — можно; закрыт — POLIS_CLOSED', () => {
    expectOk(polisOpen.check({ company: new Company(people) }));
    const closed = { at: 0, basis: 'Проект «Заказ» выполнен' };
    const company = new Company({ ...people, closed });
    expectErr(polisOpen.check({ company }), 'POLIS_CLOSED');
  });
});

describe('ProjectRules.insideClosed', () => {
  const inside = (name: string, closed?: { at: number; basis: string }) => ({
    ...{ polisId: testUuid(name), name, parentId: TEAM, closed },
  });
  const over = { at: 0, basis: 'так' };
  const task = (text: string, goalId?: string) =>
    expectOk(
      TaskAr.create(
        {
          ...{ uuid: testUuid(text), polisId: TEAM, text, assigneeId: VERA },
          ...(goalId && { goal: { projectId: goalId, name: 'Цель' } }),
        },
        VERA,
        0,
      ),
    );
  /** Её же строка в отказе: делает Вера. */
  const row = (text: string) => ({
    ...{ taskId: testUuid(text), text, personIds: [VERA] },
  });

  it('внутри пусто, закрыто или стоит глубже — можно', () => {
    const stopped = project('Касса');
    expectOk(stopped.stop('так', VERA, 1));
    const deep = { ...inside('Глубже'), parentId: testUuid('Школа') };
    for (const ctx of [
      { inside: [], within: [] },
      { inside: [inside('Школа', over), deep], within: [stopped] },
    ]) {
      expectOk(insideClosed.check({ project: owning, ...ctx, tasks: [] }));
    }
  });

  it('цель держат её открытые задачи; чужие, закрытые и дела полиса — нет', () => {
    const goal = project('Сайт');
    const around = { inside: [inside('Школа')], within: [project('Касса')] };
    const [other, loose, done] = [
      task('Чужая', testUuid('Касса')),
      task('Текущая'),
      task('Готова', goal.uuid),
    ];
    expectOk(done.complete(VERA, 1));
    const free = [other, loose, done];
    expectOk(insideClosed.check({ project: goal, ...around, tasks: free }));

    const tasks = [...free, task('Вёрстка', goal.uuid)];
    const res = insideClosed.check({ project: goal, ...around, tasks });
    expect(expectErr(res, 'PROJECT_INSIDE_OPEN').payload).toEqual({
      ...{ projects: [], polises: [] },
      tasks: [row('Вёрстка')],
    });
  });

  it('проект держит задача его полиса; задача открытой цели не названа: названа цель', () => {
    const [goal, shut] = [project('Сайт'), project('Касса')];
    expectOk(shut.stop('так', VERA, 1));
    const [loose, done] = [task('Текущая'), task('Готова')];
    expectOk(done.cancel('так', VERA, 1));
    const own = { project: owning, inside: [], within: [shut] };
    expectOk(insideClosed.check({ ...own, tasks: [done] }));
    const alone = insideClosed.check({ ...own, tasks: [loose, done] });
    const named = [row('Текущая')];
    expect(expectErr(alone, 'PROJECT_INSIDE_OPEN').payload).toEqual({
      ...{ projects: [], polises: [], tasks: named },
    });

    const res = insideClosed.check({
      project: owning,
      inside: [inside('Без дела')],
      within: [goal, shut],
      tasks: [loose, task('Вёрстка', goal.uuid), task('Забыта', shut.uuid)],
    });
    expect(expectErr(res, 'PROJECT_INSIDE_OPEN').payload).toEqual({
      projects: [{ projectId: goal.uuid, name: 'Сайт' }],
      polises: [{ polisId: testUuid('Без дела'), name: 'Без дела' }],
      tasks: [...named, row('Забыта')],
    });
  });

  it('названо, кто делает; у ждущей — кто ещё может взять', () => {
    const goal = project('Сайт');
    const place = { projectId: goal.uuid, name: 'Сайт' };
    const content = { polisId: TEAM, text: 'Замеры', goal: place };
    const personIds = [VERA, OLEG, MARAT];
    const input = { uuid: testUuid('listed'), ...content, personIds };
    const listed = expectOk(TaskAr.create(input, VERA, 0));
    const held = () => {
      const ctx = { project: goal, inside: [], within: [], tasks: [listed] };
      const refusal = expectErr(insideClosed.check(ctx), 'PROJECT_INSIDE_OPEN');
      return refusal.payload.tasks?.map((one) => one.personIds);
    };
    expectOk(listed.decline('Нет', OLEG, 1));
    expect(held()).toEqual([[VERA, MARAT]]);
    expectOk(listed.take(MARAT, 2));
    expect(held()).toEqual([[MARAT]]);
  });

  it('задача приложения держит так же: названы оно, вид, ключ и люди', () => {
    const goal = project('Сайт');
    const about = { kind: 'joinRequest', key: 'group-1' };
    const content = { polisId: TEAM, text: 'Заявка', personIds: [VERA] };
    const uuid = testUuid('request');
    const place = { projectId: goal.uuid, name: 'Сайт' };
    const input = { uuid, ...about, ...content, refs: { id: 'g1' } };
    const request = expectOk(
      TaskAr.createByApp({ ...input, goal: place }, 'open-school', 0),
    );
    const ctx = { project: goal, inside: [], within: [] };
    const res = insideClosed.check({ ...ctx, tasks: [request] });
    expect(expectErr(res, 'PROJECT_INSIDE_OPEN').payload.tasks).toEqual([
      {
        ...{ taskId: uuid, text: 'Заявка', personIds: [VERA] },
        app: { name: 'open-school', ...about },
      },
    ]);
    expectOk(request.close('expired', 1));
    expectOk(insideClosed.check({ ...ctx, tasks: [request] }));
  });

  it('закрытую цель открытая задача не держит: «закрыта» скажет она сама', () => {
    const goal = project('Сайт');
    expectOk(goal.stop('так', VERA, 1));
    const tasks = [task('Вёрстка', goal.uuid)];
    expectOk(
      insideClosed.check({ project: goal, inside: [], within: [], tasks }),
    );
  });

  it('дело закрыто — открытое внутри не держит: полис работает дальше', () => {
    const ended = ProjectAr.restore(owning.snapshot());
    expectOk(ended.become('department', 'так', VERA, 1));
    const ctx = { inside: [inside('Поток')], within: [project('Сайт')] };
    const tasks = [task('Текущая')];
    expectOk(insideClosed.check({ project: ended, ...ctx, tasks }));
  });

  it('полис назван, только если открытого дела у него нет', () => {
    const shop = { polisId: owning.ownPolisId ?? '', name: 'Заказ' };
    const ctx = {
      project: owning,
      inside: [{ ...inside('Школа'), ...shop }, inside('Без дела')],
      within: [owning],
      tasks: [],
    };
    const { payload } = expectErr(
      insideClosed.check(ctx),
      'PROJECT_INSIDE_OPEN',
    );
    expect(payload).toEqual({
      projects: [{ projectId: owning.uuid, name: 'Заказ' }],
      polises: [{ polisId: testUuid('Без дела'), name: 'Без дела' }],
      tasks: [],
    });
  });
});

describe('ProjectRules.sentByPolisOwner', () => {
  const ownerApp = 'open-school';

  it('хозяин не назван, пишет он сам или команда polis — можно', () => {
    expectOk(sentByPolisOwner.check({ sender: {} }));
    expectOk(sentByPolisOwner.check({ sender: { app: 'shop' } }));
    expectOk(sentByPolisOwner.check({ sender: { ownerApp, app: ownerApp } }));
    expectOk(sentByPolisOwner.check({ sender: { ownerApp, app: 'cli' } }));
  });

  it('другое приложение и безымянное — POLIS_OWNER_APP_OTHER', () => {
    for (const sender of [{ ownerApp, app: 'shop' }, { ownerApp }]) {
      const res = sentByPolisOwner.check({ sender });
      expect(expectErr(res, 'POLIS_OWNER_APP_OTHER').payload).toEqual({
        ownerApp,
      });
    }
  });
});

describe('Канал agent: дела ведёт агент по поручению человека', () => {
  const ownerApp = 'u7-dev';
  const agent = { app: 'agent' };

  it('sentByOwnerOrAgent: пускает и его, прочим — как sentByPolisOwner', () => {
    for (const app of [ownerApp, 'cli', 'agent']) {
      expectOk(sentByOwnerOrAgent.check({ sender: { ownerApp, app } }));
    }
    expectOk(sentByOwnerOrAgent.check({ sender: agent }));
    for (const sender of [{ ownerApp, app: 'shop' }, { ownerApp }]) {
      const res = sentByOwnerOrAgent.check({ sender });
      expectErr(res, 'POLIS_OWNER_APP_OTHER');
    }
  });

  it('byPerson: агенту — отказ, назван хозяин или нет; прочим молчит', () => {
    for (const sender of [agent, { ...agent, ownerApp }]) {
      expectErr(byPerson.check({ sender }), 'PROJECT_BY_PERSON_ONLY');
    }
    for (const sender of [{}, { app: 'cli' }, { app: 'shop' }]) {
      expectOk(byPerson.check({ sender }));
    }
  });

  it('agentInNested: вложенную — можно, верхнюю — только человек', () => {
    const top = project('Портал');
    const goal = { projectId: top.uuid, name: 'Портал' };
    const nested = expectOk(
      ProjectAr.create(
        {
          ...{ uuid: testUuid('menu'), polisId: testUuid('polis') },
          ...{ name: 'Меню', result: 'Работает', managerId: VERA },
          inside: { goal, order: 1 },
        },
        VERA,
        0,
      ),
    );
    expectOk(agentInNested.check({ sender: agent, project: nested }));
    const res = agentInNested.check({ sender: agent, project: top });
    expectErr(res, 'PROJECT_BY_PERSON_ONLY');
    expectOk(agentInNested.check({ sender: {}, project: top }));
  });
});
