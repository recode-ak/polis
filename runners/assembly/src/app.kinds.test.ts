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
 */
const [LEADER, VERA, INNA, GULNARA] = [
  testUuid('nurbolat'),
  testUuid('vera'),
  testUuid('inna'),
  testUuid('gulnara'),
];
const NAMES = {
  ...{ [LEADER]: 'Нурболат', [VERA]: 'Вера' },
  ...{ [INNA]: 'Инна', [GULNARA]: 'Гульнара' },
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
