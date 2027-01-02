import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { rmSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { App } from '@polis/assembly';
import {
  ExternalAppsModuleDef,
  ListAppsUcDef,
} from '@polis/domain/apps/contract';
import {
  ExternalGetHistoryUcDef,
  ExternalHistoryModuleDef,
} from '@polis/domain/history/contract';
import {
  ExternalGetProjectWorkUcDef,
  ExternalGetWorkUcDef,
  ExternalLaborModuleDef,
  ExternalListWorkUcDef,
} from '@polis/domain/labor/contract';
import {
  ExternalGetPolisUcDef,
  ExternalListPolisesUcDef,
  ExternalPolisModuleDef,
} from '@polis/domain/polis/contract';
import {
  ExternalGetProjectUcDef,
  ExternalListProjectsUcDef,
  ExternalProjectsModuleDef,
} from '@polis/domain/projects/contract';
import {
  type Caller,
  GuestCaller,
  type Identified,
  UserCaller,
} from 'dmg-core';
import { HttpCommandTransport, ModuleApi } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  MemoryLogger,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { person, type UsersSource } from 'open-users/connect';
import { PolisServer } from './polis-server';

// Сервис на настоящем HTTP. Процесс, сигналы и команда рядом — main.test.ts.

const [ANNA, BORIS] = [testUuid('anna'), testUuid('boris')];
const people = [
  person({ uuid: ANNA, name: 'Анна', telegramId: 1 }),
  person({ uuid: BORIS, name: 'Борис', telegramId: 2 }),
];
const guest = new GuestCaller<Identified>();

const dir = useTempDir('polis-server-');
const file = () => dir().file('polis.polis.json');

const appOn = (users: UsersSource, logger = new MemoryLogger()) =>
  new App({ mode: 'test', dataDir: dir().path, users }, { logger });

let polisId: string;
let projectId: string;
let server: PolisServer | undefined;
beforeEach(async () => {
  const app = appOn({ people });
  const anna = new UserCaller<Identified>({ uuid: ANNA });
  const act = async (module: string, uc: string, input: object) =>
    expectOk(
      await app.dispatchByName(module, { uc, input }, anna, testTrace()),
    );
  const made = await act('polis', 'registerPolis', {
    name: 'u7-dev',
    leaderId: ANNA,
    basis: 'так решили',
  });
  ({ polisId } = made as { polisId: string });
  const member = { personId: BORIS, voice: false, basis: 'дизайн' };
  await act('polis', 'acceptMember', { polisId, ...member });
  const plan = { polisId, name: 'Сайт', result: 'Есть', managerId: BORIS };
  const project = await act('projects', 'createProject', plan);
  ({ projectId } = project as { projectId: string });
});
afterEach(async () => {
  await server?.stop();
  server = undefined;
});

/** Сервис и его клиент — то, на чём стоит подключение пакета. */
function live(users: UsersSource = { people }) {
  const logger = new MemoryLogger();
  server = PolisServer.start(appOn(users, logger), 0, logger);
  const { url } = server;
  // Срок большой: проверяем сервис, а не терпение клиента.
  const spec = { url, app: 'shop', logger, timeoutMs: 30_000 };
  const transport = new HttpCommandTransport<Identified>(spec);
  const api = new ModuleApi(ExternalPolisModuleDef, transport, logger);
  const projects = new ModuleApi(ExternalProjectsModuleDef, transport, logger);
  const labor = new ModuleApi(ExternalLaborModuleDef, transport, logger);
  const history = new ModuleApi(ExternalHistoryModuleDef, transport, logger);
  const apps = new ModuleApi(ExternalAppsModuleDef, transport, logger);
  return {
    url,
    logger,
    projects,
    labor,
    polis: (
      input: { polisId: string } | { name: string },
      by: Caller<Identified> = guest,
    ) => api.dispatch(ExternalGetPolisUcDef.command(input), by, testTrace()),
    history: (objectId: string) =>
      history.dispatch(
        ExternalGetHistoryUcDef.command({ objectId }),
        guest,
        testTrace(),
      ),
    apps: () => apps.dispatch(ListAppsUcDef.command({}), guest, testTrace()),
    list: () =>
      api.dispatch(ExternalListPolisesUcDef.command({}), guest, testTrace()),
    /** Команда как есть, мимо договора. */
    raw: (module: string, uc: string, input: object) => {
      const boris = new UserCaller<Identified>({ uuid: BORIS });
      return transport.send(module, { uc, input }, boris, testTrace());
    },
  };
}

describe('чтения', () => {
  it('гость и человек, по uuid и по имени — одна компания с именами людей', async () => {
    const { polis } = live();

    const answer = expectOk(await polis({ polisId }));

    expect(answer).toMatchObject({
      polisId,
      name: 'u7-dev',
      leader: { personId: ANNA, name: 'Анна' },
      members: [
        { person: { personId: ANNA, name: 'Анна' }, voice: true },
        { person: { personId: BORIS, name: 'Борис' }, voice: false },
      ],
    });
    const boris = new UserCaller<Identified>({ uuid: BORIS });
    expect(expectOk(await polis({ name: 'U7-dev' }, boris))).toEqual(answer);
  });

  it('список; компании нет — POLIS_NOT_FOUND', async () => {
    const { list, polis } = live();

    expect(expectOk(await list()).map(({ name }) => name)).toEqual(['u7-dev']);
    expectErr(await polis({ polisId: ANNA }), 'POLIS_NOT_FOUND');
  });

  it('история — одним запросом по id компании и проекта; id незнаком — HISTORY_NOT_FOUND', async () => {
    const { history } = live();
    const by = { personId: ANNA, name: 'Анна' };
    const boris = { personId: BORIS, name: 'Борис' };

    expect(expectOk(await history(polisId))).toMatchObject({
      object: 'polis',
      records: [
        { no: 1, kind: 'registered', by, person: by },
        { no: 2, kind: 'accepted', by, person: boris },
      ],
    });
    expect(expectOk(await history(projectId))).toMatchObject({
      object: 'project',
      records: [{ no: 1, kind: 'created', by, manager: boris }],
    });
    expectErr(await history(ANNA), 'HISTORY_NOT_FOUND');
  });
});

describe('приложения', () => {
  it('список — гостю, у каждого имя и подпись', async () => {
    expect(expectOk(await live().apps())).toStrictEqual({
      apps: [
        { name: 'polis', label: 'Open Polis' },
        { name: 'open-users', label: 'Open Users' },
        { name: 'open-school', label: 'Open School' },
        { name: 'u7-dev', label: 'U7 Dev' },
      ],
    });
  });
});

describe('чтения проектов и работы', () => {
  const manager = { personId: BORIS, name: 'Борис' };
  const ask = () => testTrace();

  it('проект и список — гостю, с именами людей', async () => {
    const { projects } = live();

    const project = await projects.dispatch(
      ExternalGetProjectUcDef.command({ projectId }),
      guest,
      ask(),
    );
    const list = await projects.dispatch(
      ExternalListProjectsUcDef.command({ polisId }),
      guest,
      ask(),
    );

    expect(expectOk(project)).toMatchObject({ name: 'Сайт', manager });
    expect(expectOk(list)).toMatchObject([{ projectId, manager }]);
  });

  it('сводка и записи — тоже; записи нет — WORK_NOT_FOUND', async () => {
    const { labor } = live();

    const summary = await labor.dispatch(
      ExternalGetProjectWorkUcDef.command({ projectId }),
      guest,
      ask(),
    );
    const list = await labor.dispatch(
      ExternalListWorkUcDef.command({ projectId }),
      guest,
      ask(),
    );
    const missing = await labor.dispatch(
      ExternalGetWorkUcDef.command({ workId: testUuid('missing') }),
      guest,
      ask(),
    );

    expect(expectOk(summary)).toMatchObject({ topics: [], running: false });
    expect(expectOk(list)).toEqual([]);
    expectErr(missing, 'WORK_NOT_FOUND');
  });
});

describe('действия', () => {
  it('человек меняет свой проект по сети: запись — в файле, в журнале — он и приложение', async () => {
    const { raw } = live();
    const said = { projectId, due: '2027-06-01', reason: 'Добавили оплату' };

    expect(await raw('projects', 'changeProject', said)).toEqual({
      ok: true,
      value: {},
    });

    const events = await Bun.file(dir().file('events.json')).json();
    expect(events.at(-1)).toMatchObject({
      objectId: projectId,
      event: 'projects.project.changed',
      by: BORIS,
      due: '2027-06-01',
    });
    const [day] = await Array.fromAsync(
      new Bun.Glob('oplog/*.jsonl').scan({ cwd: dir().path }),
    );
    const lines = (await Bun.file(dir().file(day ?? '')).text()).trim();
    expect(JSON.parse(lines.split('\n').at(-1) ?? '')).toMatchObject({
      op: 'changeProject',
      caller: { kind: 'user', subjectId: BORIS },
      trace: { channel: { name: 'shop' } },
    });
  });
});

describe('анкеты', () => {
  it('вход открыт: круга нет — так и отвечает', async () => {
    const roundId = testUuid('round');
    const res = await live().raw('questionnaires', 'getRound', { roundId });
    expect(res).toMatchObject({
      ok: false,
      error: { code: 'ROUND_NOT_FOUND', payload: { roundId } },
    });
  });
});

describe('мероприятия', () => {
  it('вход открыт: мероприятия нет — так и отвечает', async () => {
    const activityId = testUuid('activity');
    const res = await live().raw('activities', 'getActivity', { activityId });
    expect(res).toMatchObject({
      ok: false,
      error: { code: 'ACTIVITY_NOT_FOUND', payload: { activityId } },
    });
  });
});

describe('отчёты', () => {
  it('человек записал о себе и прочёл', async () => {
    const { raw } = live();
    const reportId = testUuid('report');
    const day = '2026-01-10';
    const said = { reportId, polisId, goalId: projectId, day, text: 'Макет' };
    expectOk(await raw('reports', 'writeReport', said));

    const days = { from: day, to: day, timeZone: 'Asia/Oral' };
    const res = await raw('reports', 'listReports', { polisId, ...days });
    expect(res).toMatchObject({
      ok: true,
      value: {
        entries: [
          {
            ...{ id: reportId, by: { personId: BORIS, name: 'Борис' } },
            ...{ goal: { projectId, name: 'Сайт' }, words: { text: 'Макет' } },
          },
        ],
      },
    });
  });
});

describe('сервис людей молчит — компания без имён', () => {
  const nameless = {
    leader: { personId: ANNA },
    members: [{ person: { personId: ANNA } }, { person: { personId: BORIS } }],
  };
  /** Ответ с тем, чего в нём быть не должно, — именем — не пройдёт. */
  const peopleOf = (answer: {
    leader: unknown;
    members: { person: unknown }[];
  }) => ({
    leader: answer.leader,
    members: answer.members.map(({ person }) => ({ person })),
  });

  it('не слушает', async () => {
    const closed = Bun.serve({ port: 0, fetch: () => new Response() });
    const url = `http://127.0.0.1:${closed.port}`;
    await closed.stop(true);

    const { polis } = live({ url, app: 'polis' });

    expect(peopleOf(expectOk(await polis({ polisId })))).toEqual(nameless);
  });

  it('завис: сервис ждёт его 3 с и отвечает', async () => {
    const hung = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: () => new Promise<Response>(() => {}),
    });
    try {
      const url = `http://127.0.0.1:${hung.port}`;
      const { polis } = live({ url, app: 'polis' });

      expect(peopleOf(expectOk(await polis({ polisId })))).toEqual(nameless);
    } finally {
      await hung.stop(true);
    }
  }, 30_000);
});

describe('не открыто', () => {
  it.each([
    ['запись', 'polis', 'registerPolis', { name: 'Чужая' }],
    ['хозяин', 'polis', 'setOwnerApp', { ownerApp: 'u7-dev', basis: 'моё' }],
    ['закрыть', 'polis', 'closePolis', { basis: 'Проект «Чужой» выполнен' }],
    ['сменить вид', 'polis', 'setPolisKind', { kind: 'company', basis: 'моё' }],
    ['передать проект', 'projects', 'transferProject', {}],
    ['открытые проекты', 'projects', 'listOpenProjects', {}],
    ['выполненные поручения', 'projects', 'listDoneTasks', {}],
    ['поручения человека', 'projects', 'listDoneTasks', { personId: ANNA }],
    ['дела полиса', 'projects', 'listDeals', {}],
    ['ход дел', 'projects', 'listDealSteps', {}],
    ['задачи дел', 'projects', 'listDealTasks', {}],
    ['чей репозиторий', 'projects', 'findProjectsByRepos', { repos: [] }],
    ['скрыть запись', 'labor', 'hideWork', {}],
    ['сделанная работа', 'labor', 'listDoneWork', {}],
    ['работа человека', 'labor', 'listDoneWork', { personId: ANNA }],
    ['приём сессии', 'artifacts', 'acceptSessionPart', {}],
    ['разобранное', 'artifacts', 'listParsedWork', {}],
    ['подтвердить', 'artifacts', 'confirmRecorded', {}],
    ['что идёт', 'artifacts', 'getLiveWork', {}],
    ['стереть слова', 'artifacts', 'eraseWords', {}],
    ['люди', 'user', 'getUsersByIds', { userIds: [ANNA] }],
  ])('%s — OPERATION_NOT_FOUND, файл прежний', async (_, module, uc, input) => {
    const before = await Bun.file(file()).text();

    const res = await live().raw(module, uc, input);

    expect(res).toMatchObject({
      ok: false,
      error: { code: 'OPERATION_NOT_FOUND', payload: { module, uc } },
    });
    expect(await Bun.file(file()).text()).toBe(before);
  });
});

describe('где слушает', () => {
  it('на 127.0.0.1 и ни на каком другом адресе машины', async () => {
    const { url } = live();
    const { port } = new URL(url);
    const others = Object.values(networkInterfaces())
      .flatMap((list) => list ?? [])
      .filter(({ family, internal }) => family === 'IPv4' && !internal)
      .map(({ address }) => address);

    expect(url).toBe(`http://127.0.0.1:${port}`);
    expect((await fetch(`${url}/health`)).status).toBe(200);
    for (const address of ['127.0.0.2', ...others]) {
      const signal = AbortSignal.timeout(2000);
      const asked = fetch(`http://${address}:${port}/health`, { signal });
      await expect(asked).rejects.toThrow();
    }
  });
});

describe('/health', () => {
  const health = async (url: string) => {
    const res = await fetch(`${url}/health`);
    return [res.status, await res.text()];
  };

  it('данные читаются — 200 и число компаний; компаний ещё нет — 0', async () => {
    const { url } = live();

    expect(await health(url)).toEqual([200, 'компаний — 1']);
    rmSync(file());
    expect(await health(url)).toEqual([200, 'компаний — 0']);
  });

  it('файл испорчен, каталог пропал — 503, причина — в журнале; починили — 200', async () => {
    const { url, logger } = live();
    const good = await Bun.file(file()).text();
    const reasons = () => logger.records.map(({ meta }) => meta?.message);

    await Bun.write(file(), good.slice(0, -5));
    expect(await health(url)).toEqual([503, 'данные не читаются']);
    expect(reasons().at(-1)).toContain(file());
    await Bun.write(file(), good);
    expect((await health(url))[0]).toBe(200);
    dir().dispose();
    expect((await health(url))[0]).toBe(503);
    expect(reasons().at(-1)).toBe(`Каталога данных нет: ${dir().path}`);
  });
});
