import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { PolisJsonRepo } from '@polis/be-polis';
import { ProjectJsonRepo } from '@polis/be-projects';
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

// Полис меняет вид, а дело, чей он был, закрывается: приложение целиком, данные
// на диске. Каждый шаг — новое приложение, как новый процесс.

const dir = useTempDir('app-kinds-');
const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2027, 0, 11);
/**
 * Нурболат ведёт компанию и школу; Вера — организатор школы, в компании член;
 * Инна — организатор компании, в школе её нет; Гульнара — участница школы.
 * Олега в компании нет: в школу его принимает свой случай.
 */
const [LEADER, VERA, INNA, GULNARA, OLEG] = [
  testUuid('nurbolat'),
  testUuid('vera'),
  testUuid('inna'),
  testUuid('gulnara'),
  testUuid('oleg'),
];
const NAMES = {
  ...{ [LEADER]: 'Нурболат', [VERA]: 'Вера' },
  ...{ [INNA]: 'Инна', [GULNARA]: 'Гульнара' },
  [OLEG]: 'Олег',
};
const people = Object.entries(NAMES).map(([uuid, name], at) =>
  person({ uuid, name, telegramId: 1001 + at }),
);
const shown = (personId: string) => ({ personId, name: NAMES[personId] });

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
const act = async <T = object>(path: string, input: object, by = LEADER) =>
  expectOk(await send(path, input, by)) as T;
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

const why = 'так решили';
const basis = 'Школа работает дальше, без срока';
type Kind = 'project' | 'department' | 'company';

const found = async (parentId: string, name: string, kind: Kind) => {
  const input = { parentId, kind, name, leaderId: LEADER, basis: why };
  return (await act<{ polisId: string }>('polis.foundPolis', input)).polisId;
};
const create = async (polisId: string, name: string, own: object) => {
  const input = { polisId, name, result: 'Работает', ...own };
  return (await act<{ projectId: string }>('projects.createProject', input))
    .projectId;
};
const change = (polisId: string, kind: Kind, by = LEADER) =>
  send('projects.changePolisKind', { polisId, kind, basis }, by);

const result = 'Выпуск сдан';
const toProject = (polisId: string, by = LEADER) =>
  send(
    'projects.changePolisKind',
    { polisId, kind: 'project', basis, result },
    by,
  );
const made = async (res: ReturnType<typeof toProject>) =>
  (expectOk(await res) as { projectId: string }).projectId;

const polis = async (polisId: string) =>
  plain(await act('polis.getPolis', { polisId, nested: true }));
const project = async (projectId: string) =>
  plain(await act('projects.getProject', { projectId }));
const history = async (objectId: string) =>
  plain(await act<{ records: object }>('history.getHistory', { objectId }))
    .records;
const FILES = ['polis.polis.json', 'projects.project.json', 'events.json'];
const files = () =>
  Promise.all(FILES.map((name) => Bun.file(dir().file(name)).text()));

let company: string;
let school: string;
let deal: string;
beforeEach(async () => {
  now = T0;
  const made = { name: 'u7-dev', leaderId: LEADER, basis: why };
  ({ polisId: company } = await act('polis.registerPolis', made));
  school = await found(company, 'U7 School', 'project');
  deal = await create(company, 'Школа', { ownPolisId: school });
  for (const [polisId, personId] of [
    [school, VERA],
    [company, VERA],
    [company, INNA],
  ]) {
    const member = { polisId, personId, voice: true, basis: why };
    await act('polis.acceptMember', member);
  }
  for (const [polisId, personId] of [
    [school, VERA],
    [company, INNA],
  ]) {
    await act('polis.addOrganizer', { polisId, personId, basis: why });
  }
  const gulnara = { polisId: school, personId: GULNARA };
  await act('polis.addParticipant', gulnara);
  await act('polis.openEnrollment', { polisId: school });
  now = T0 + DAY;
});

describe('App: полис меняет вид', () => {
  it.each(['department', 'company'] as const)(
    'проект → %s: дело закрыто, полис работает, люди, набор и id прежние',
    async (kind) => {
      const before = await polis(school);

      expect(expectOk(await change(school, kind))).toEqual({});

      expect(await polis(school)).toMatchObject({ ...before, kind });
      expect(await polis(school)).not.toHaveProperty('closed');
      const listed = { department: 'departments', company: 'companies' }[kind];
      expect((await polis(company))[listed]).toEqual([
        { polisId: school, name: 'U7 School' },
      ]);
      const said = { at: now, by: shown(LEADER) };
      const words = { text: basis, at: now };
      expect(await project(deal)).toMatchObject({
        ...{ state: 'stopped', ownPolisId: school, manager: shown(LEADER) },
        closed: { ...said, became: kind, reason: words },
      });
      expect((await history(school)).at(-1)).toEqual({
        ...{ kind: 'kindChanged', no: 6, ...said },
        ...{ polisKind: kind, basis: words, was: { polisKind: 'project' } },
      });
      expect((await history(deal)).at(-1)).toEqual({
        ...{ kind: 'stopped', no: 2, ...said, reason: words, became: kind },
      });
      const listing = { polisId: company };
      const list = plain(await act('projects.listProjects', listing));
      expect(list).toMatchObject([
        { projectId: deal, state: 'stopped', closed: { became: kind } },
      ]);
      const asked = { polisId: school };
      const seen = plain(await act('polis.getParticipants', asked));
      expect(seen.participants).toHaveLength(1);
      expect((await polis(company)).members).toHaveLength(3);
    },
  );

  it('подразделение → компания: дело закрыто раньше — его записи прежние', async () => {
    expectOk(await change(school, 'department'));
    const ended = [await project(deal), await history(deal)];
    now += DAY;

    expectOk(await change(school, 'company'));

    expect((await polis(school)).kind).toBe('company');
    expect([await project(deal), await history(deal)]).toEqual(ended);
    expect((await history(school)).at(-1)).toMatchObject({
      ...{ polisKind: 'company', was: { polisKind: 'department' } },
    });
  });

  it('без дела: меняется только полис', async () => {
    const bare = await found(company, 'Кафе', 'project');
    const [, projects] = await files();
    expectOk(await change(bare, 'department'));
    expect((await polis(bare)).kind).toBe('department');
    expect((await files())[1]).toBe(projects as string);
  });

  it('стадии, принимающая и открытое внутри — как были; дальше внутри живут по-новому', async () => {
    const stage = { name: 'Набор', result: 'Группа', check: 'Список' };
    await act('projects.addStage', { projectId: deal, ...stage });
    await act('projects.startStage', { projectId: deal, stage: 1 });
    const named = { projectId: deal, acceptorId: GULNARA, reason: why };
    await act('projects.assignAcceptor', named);
    const goal = await create(school, 'Сайт', { managerId: VERA });
    const stream = await found(school, 'Поток', 'project');
    const inner = await create(school, 'Поток', { ownPolisId: stream });
    const { stages } = await project(deal);

    expectOk(await change(school, 'department'));

    expect(await project(deal)).toMatchObject({
      ...{ stages, acceptor: shown(GULNARA), state: 'stopped' },
    });
    for (const id of [goal, inner]) {
      expect((await project(id)).state).toBe('open');
    }
    expect((await polis(school)).inside).toMatchObject([{ polisId: stream }]);

    // Внутри теперь встаёт подразделение, а поток закрывается, как прежде.
    const office = await found(school, 'Методисты', 'department');
    expect((await polis(school)).departments).toMatchObject([
      { polisId: office },
    ]);
    await act('projects.stopProject', { projectId: inner, reason: why });
    expect(await polis(stream)).toHaveProperty('closed');
    expect(await polis(school)).not.toHaveProperty('closed');
  });

  it('слова полиса и дела исправляет, кто перевёл; закрыть дело ещё раз нельзя', async () => {
    expectOk(await change(school, 'department'));
    const text = 'Часть u7-dev';
    const words = { polisId: school, record: 6, basis: text };
    await act('polis.correctBasis', words);
    const fix = { projectId: deal, record: 2, field: 'reason', text };
    await act('projects.correctWords', fix);

    const corrected = { text, previous: [{ text: basis }] };
    const { closed } = await project(deal);
    expect(closed).toMatchObject({ became: 'department', reason: corrected });
    const record = (await history(school)).find(
      ({ kind }: { kind: string }) => kind === 'kindChanged',
    );
    expect(record).toMatchObject({ basis: corrected });

    const stop = { projectId: deal, reason: why };
    const again = await send('projects.stopProject', stop);
    expect(expectErr(again, 'PROJECT_CLOSED').payload).toEqual({
      ...{ state: 'stopped', became: 'department' },
    });
    expect(await polis(school)).not.toHaveProperty('closed');
  });
});

describe('App: вид не сменить — ни у полиса, ни у дела ничего не записано', () => {
  const refused = async (code: string, ...of: Parameters<typeof change>) => {
    const before = await files();
    expectErr(await change(...of), code);
    expect(await files()).toEqual(before);
  };

  it('место: внутри проекта и внутри подразделения', async () => {
    const stream = await found(school, 'Поток', 'project');
    const inner = await create(school, 'Поток', { ownPolisId: stream });
    await refused('POLIS_PLACE_FORBIDDEN', stream, 'department');
    await refused('POLIS_PLACE_FORBIDDEN', stream, 'company');
    expect((await project(inner)).state).toBe('open');

    expectOk(await change(school, 'department'));
    await refused('POLIS_PLACE_FORBIDDEN', stream, 'company');
    expectOk(await change(stream, 'department'));
    await refused('POLIS_PLACE_FORBIDDEN', stream, 'company');
  });

  it('право: только полиса, только родителя, гость; вошла из родителя — можно', async () => {
    for (const by of [VERA, INNA, GULNARA]) {
      await refused('ACCESS_DENIED', school, 'department', by);
    }
    await act('polis.enterPolis', { polisId: school, basis: why }, INNA);
    expectOk(await change(school, 'department', INNA));
    expect((await project(deal)).closed.by).toEqual(shown(INNA));
  });

  it('организатор обоих, но не верхнего: спрашивают прямого родителя', async () => {
    const stream = await found(school, 'Поток', 'project');
    await act('polis.enterPolis', { polisId: stream, basis: why }, VERA);
    expectOk(await change(school, 'department'));
    expectOk(await change(stream, 'department', VERA));
  });

  it('уже такой, компания, стоит сама, закрыт, нет такого', async () => {
    const shop = await found(company, 'Магазин', 'company');
    await refused('POLIS_KIND_SAME', shop, 'company');
    await refused('POLIS_KIND_FINAL', shop, 'department');
    await refused('POLIS_PARENT_ABSENT', company, 'department');
    await refused('POLIS_PARENT_ABSENT', company, 'department', GULNARA);
    await refused('POLIS_NOT_FOUND', testUuid('nobody'), 'department');
    await act('projects.stopProject', { projectId: deal, reason: why });
    await refused('POLIS_CLOSED', school, 'department');
  });
});

/** Записи полисов и дел по порядку; `failing` — чья падает. */
const watch = (failing?: string) => {
  const saved: string[] = [];
  const spies = [PolisJsonRepo, ProjectJsonRepo].map(({ prototype }) => {
    const save = prototype.save;
    return spyOn(prototype, 'save').mockImplementation(async function (
      this: never,
      ar: never,
    ) {
      const { uuid } = ar as { uuid: string };
      if (uuid === failing) throw new Error('диск');
      await save.call(this, ar);
      saved.push(uuid);
    });
  });
  return { saved, stop: () => spies.map((spy) => spy.mockRestore()) };
};

describe('App: смена вида — порядок записи и сбой', () => {
  let watching: ReturnType<typeof watch> | undefined;
  afterEach(() => watching?.stop());

  it('полис, потом дело', async () => {
    watching = watch();
    expectOk(await change(school, 'department'));
    expect(watching.saved).toEqual([school, deal]);
  });

  it.each([
    ['полис', () => school, 'project'],
    ['дело', () => deal, 'department'],
  ] as const)(
    'не записался %s — дело открыто; повтор доводит, записей по одной',
    async (_, failing, kind) => {
      watching = watch(failing());
      expectErr(await change(school, 'department'), 'SERVER_INTERNAL');
      watching.stop();
      expect((await polis(school)).kind).toBe(kind);
      expect((await project(deal)).state).toBe('open');

      expectOk(await change(school, 'department'));

      expect((await polis(school)).kind).toBe('department');
      expect((await project(deal)).closed.became).toBe('department');
      const kinds = (await history(school)).map(
        ({ kind }: { kind: string }) => kind,
      );
      expect(kinds.filter((one: string) => one === 'kindChanged')).toEqual([
        'kindChanged',
      ]);
      expect(await history(deal)).toHaveLength(2);
      const again = await change(school, 'department');
      expectErr(again, 'POLIS_KIND_SAME');
    },
  );

  it('полис записан, дело — нет, и его закрыли иначе: полис закрыт, дело тоже', async () => {
    watching = watch(deal);
    expectErr(await change(school, 'department'), 'SERVER_INTERNAL');
    watching.stop();
    await act('projects.stopProject', { projectId: deal, reason: why });
    expect((await project(deal)).closed).not.toHaveProperty('became');
    expect(await polis(school)).toMatchObject({ kind: 'department' });
    expect(await polis(school)).toHaveProperty('closed');
  });
});

const kindsOf = async (objectId: string) =>
  (await history(objectId)).map(({ kind }: { kind: string }) => kind);

describe('App: подразделение становится проектом', () => {
  const list = async (polisId: string) =>
    plain(await act('projects.listProjects', { polisId }));
  const refused = async (code: string, polisId: string, by = LEADER) => {
    const before = await files();
    const { payload } = expectErr(await toProject(polisId, by), code);
    expect(await files()).toEqual(before);
    return payload;
  };
  let office: string;
  beforeEach(async () => {
    office = await found(company, 'Методисты', 'department');
  });

  it('в компании: у родителя новое дело, полис и всё внутри прежние', async () => {
    const guest = { polisId: office, personId: GULNARA };
    await act('polis.addParticipant', guest);
    await act('polis.openEnrollment', { polisId: office });
    const goal = await create(office, 'Сайт', { managerId: LEADER });
    const stream = await found(office, 'Поток', 'project');
    const inner = await create(office, 'Поток', { ownPolisId: stream });
    const before = await polis(office);
    const asked = { polisId: office };
    const people = await act('polis.getParticipants', asked);

    const deal = await made(toProject(office));

    const { departments: _, ...rest } = before;
    expect(await polis(office)).toEqual({ ...rest, kind: 'project' });
    expect(await act('polis.getParticipants', asked)).toEqual(people);
    expect((await polis(company)).departments).toEqual([]);
    for (const id of [goal, inner]) {
      expect((await project(id)).state).toBe('open');
    }
    const fresh = await project(deal);
    expect(fresh).toMatchObject({
      ...{ projectId: deal, polis: { polisId: company }, ownPolisId: office },
      ...{ name: 'Методисты', state: 'open', manager: shown(LEADER) },
    });
    for (const absent of ['acceptor', 'customer', 'due', 'closed']) {
      expect(fresh).not.toHaveProperty(absent);
    }
    expect(await list(company)).toMatchObject([
      { name: 'Школа' },
      { projectId: deal, ownPolisId: office, state: 'open' },
    ]);
    const said = { at: now, by: shown(LEADER) };
    expect((await history(office)).at(-1)).toMatchObject({
      ...{ kind: 'kindChanged', ...said, polisKind: 'project' },
      ...{ basis: { text: basis }, was: { polisKind: 'department' } },
    });
    expect(await history(deal)).toMatchObject([
      { kind: 'created', no: 1, ...said, name: 'Методисты', result },
    ]);
  });

  it('в подразделении — можно; дело встаёт в нём, а не выше', async () => {
    const inner = await found(office, 'Приём', 'department');
    const deal = await made(toProject(inner));
    expect((await project(deal)).polis.polisId).toBe(office);
    expect(await list(office)).toMatchObject([{ projectId: deal }]);
  });

  it('внутри подразделение — отказ называет его; стало проектом само — можно', async () => {
    const inner = await found(office, 'Приём', 'department');
    await found(office, 'Поток', 'project');
    expect(await refused('POLIS_INSIDE_FORBIDDEN', office)).toEqual({
      polises: [{ polisId: inner, name: 'Приём' }],
    });
    await made(toProject(inner));
    await made(toProject(office));
    expect((await polis(office)).kind).toBe('project');
  });

  it('имя занято чужим делом — отказ; полис переименовали — можно', async () => {
    const goal = await create(company, 'методисты', { managerId: LEADER });
    const { name } = (await refused('PROJECT_NAME_TAKEN', office)) as {
      name: string;
    };
    expect(name).toBe('Методисты');
    const renaming = { projectId: goal, name: 'Методички' };
    await act('projects.changeProject', renaming);
    await refused('PROJECT_NAME_TAKEN', office);
    await act('projects.stopProject', { projectId: goal, reason: why });
    await refused('PROJECT_NAME_TAKEN', office);

    await act('polis.renamePolis', { polisId: office, name: 'Учебный цех' });
    const deal = await made(toProject(office));
    expect((await project(deal)).name).toBe('Учебный цех');
  });

  it('право, компания, закрытый, стоит сам, уже проект с делом', async () => {
    for (const by of [VERA, INNA, GULNARA]) {
      await refused('ACCESS_DENIED', office, by);
    }
    await refused('POLIS_KIND_FINAL', await found(company, 'Кафе', 'company'));
    await refused('POLIS_PARENT_ABSENT', company);
    await refused('POLIS_KIND_SAME', school);
    await act('projects.stopProject', { projectId: deal, reason: why });
    await refused('POLIS_CLOSED', school);
  });

  it('проект-полис без дела получает его, новой записи о виде нет', async () => {
    const bare = await found(company, 'Кружок', 'project');
    const own = await made(toProject(bare));
    expect(await project(own)).toMatchObject({ ownPolisId: bare });
    expect(await kindsOf(bare)).not.toContain('kindChanged');
    await refused('POLIS_KIND_SAME', bare);
  });

  it('круг, и второй: прежние дела закрыты, имя то же; новое выполнено — полис закрыт, люди в родителе', async () => {
    // Дело школы звалось иначе: теперь имя даёт полис.
    await act('polis.renamePolis', { polisId: school, name: 'Школа' });
    const oleg = { polisId: school, personId: OLEG, voice: true, basis: why };
    await act('polis.acceptMember', oleg);
    const deals = [deal];
    const ended: object[] = [];
    for (const _ of [1, 2]) {
      now += DAY;
      expectOk(await change(school, 'department'));
      ended.push(await project(deals.at(-1) as string));
      now += DAY;
      deals.push(await made(toProject(school)));
    }
    const [first, second, last] = deals as [string, string, string];
    expect(new Set(deals).size).toBe(3);
    expect(await list(company)).toMatchObject([
      { projectId: first, name: 'Школа', closed: { became: 'department' } },
      { projectId: second, name: 'Школа', closed: { became: 'department' } },
      { projectId: last, name: 'Школа', state: 'open' },
    ]);
    const changes = (await kindsOf(school)).filter(
      (kind: string) => kind === 'kindChanged',
    );
    expect(changes).toHaveLength(4);

    const stop = { projectId: first, reason: why };
    expectErr(await send('projects.stopProject', stop), 'PROJECT_CLOSED');
    expect(await polis(school)).not.toHaveProperty('closed');

    const { moved } = await act<{ moved: object[] }>(
      'projects.completeProject',
      { projectId: last, words: 'Выпустили' },
    );
    expect(moved).toEqual([{ personId: OLEG, voice: true }]);
    expect(await polis(school)).toHaveProperty('closed');
    expect((await polis(company)).members).toHaveLength(4);
    expect([await project(first), await project(second)]).toEqual(ended);
  });

  it('полис переименовали между переводами; новое дело берёт и прежнее своё имя', async () => {
    expectOk(await change(school, 'department'));
    await act('polis.renamePolis', { polisId: school, name: 'Академия' });
    const fresh = await made(toProject(school));
    expect((await project(fresh)).name).toBe('Академия');
    // «Школа» — у прежнего дела этого же полиса; чужой цели она занята.
    const taken = { polisId: company, name: 'Школа', result, managerId: VERA };
    const goal = await send('projects.createProject', taken);
    expectErr(goal, 'PROJECT_NAME_TAKEN');
    await act('projects.changeProject', { projectId: fresh, name: 'Школа' });
    expect((await project(fresh)).name).toBe('Школа');
  });

  describe('сбой', () => {
    let watching: ReturnType<typeof watch> | undefined;
    afterEach(() => watching?.stop());
    const failOnDeal = async (act: () => Promise<unknown>) => {
      const { prototype } = ProjectJsonRepo;
      const spy = spyOn(prototype, 'save').mockRejectedValue(new Error('диск'));
      try {
        return await act();
      } finally {
        spy.mockRestore();
      }
    };

    it('полис, потом дело', async () => {
      watching = watch();
      const deal = await made(toProject(office));
      expect(watching.saved).toEqual([office, deal]);
    });

    it('не записался полис — всё прежнее; повтор переводит', async () => {
      watching = watch(office);
      await refused('SERVER_INTERNAL', office);
      watching.stop();
      await made(toProject(office));
      expect((await polis(office)).kind).toBe('project');
    });

    it('не записалось дело — полис уже проект; повтор заводит одно, запись о виде одна', async () => {
      const res = await failOnDeal(() => toProject(office));
      expectErr(res as Awaited<ReturnType<typeof send>>, 'SERVER_INTERNAL');
      expect((await polis(office)).kind).toBe('project');
      expect(await list(company)).toHaveLength(1);

      const deal = await made(toProject(office));

      expect(await list(company)).toMatchObject([{}, { projectId: deal }]);
      expect(await kindsOf(office)).toEqual(['registered', 'kindChanged']);
      await refused('POLIS_KIND_SAME', office);
    });

    it('после круга дело завели сами, createProject: прежнее ему не мешает', async () => {
      await act('polis.renamePolis', { polisId: school, name: 'Школа' });
      expectOk(await change(school, 'department'));
      await failOnDeal(() => toProject(school));
      const fresh = await create(company, 'Школа', { ownPolisId: school });
      expect((await project(fresh)).state).toBe('open');
    });

    it('оборвался перевод из проекта, и передумали: дело прежнее, второго нет', async () => {
      await failOnDeal(() => change(school, 'department'));
      expect((await polis(school)).kind).toBe('department');
      expect(await made(toProject(school))).toBe(deal);
      expect((await polis(school)).kind).toBe('project');
      expect(await list(company)).toMatchObject([
        { projectId: deal, state: 'open', name: 'Школа' },
      ]);
    });
  });
});

/** Дело и его закрытие, какими их ждёт приложение на теге `v0.10.0`: копия схемы. */
const Person = v.object({ personId: v.string(), name: v.optional(v.string()) });
const OldProject = v.object({
  ...{ projectId: v.string(), ownPolisId: v.optional(v.string()) },
  ...{ manager: Person, managerLeft: v.boolean() },
  state: v.picklist(['open', 'completed', 'stopped']),
  closed: v.optional(
    v.object({
      ...{ by: Person, at: v.number(), cancelled: v.optional(v.boolean()) },
      reason: v.optional(v.object({ text: v.string(), at: v.number() })),
    }),
  ),
});

describe('App: сменили вид — и прежний тег', () => {
  it('v0.10.0 читает дело остановленным, и само, и в списке: новое поле — лишнее', async () => {
    expectOk(await change(school, 'company'));
    const seen = [
      await project(deal),
      ...plain(await act('projects.listProjects', { polisId: company })),
    ];
    expect(seen).toHaveLength(2);
    for (const one of seen) {
      const old = v.parse(OldProject, one);
      expect(old.state).toBe('stopped');
      expect(old.closed).toEqual({
        ...{ by: shown(LEADER), at: now },
        reason: { text: basis, at: now },
      });
    }
  });
});
