import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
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

// Передача проекта — приложение целиком, данные на диске. Каждый шаг — новое
// приложение, как новый процесс.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const T0 = Date.UTC(2027, 0, 11, 9);
const T1 = T0 + 24 * HOUR;
const [LEADER, VERA, MARAT] = [
  testUuid('nurbolat'),
  testUuid('vera'),
  testUuid('marat'),
];
const leader = { personId: LEADER, name: 'Нурболат' };
const vera = { personId: VERA, name: 'Вера' };
const people = [
  person({ uuid: LEADER, name: 'Нурболат', telegramId: 1001 }),
  person({ uuid: VERA, name: 'Вера', telegramId: 1002 }),
  person({ uuid: MARAT, name: 'Марат', telegramId: 1003 }),
];

const dir = useTempDir('app-transfer-');
let model: Bun.Server<undefined>;

const appAt = (at: number) =>
  new App(
    {
      ...{ mode: 'test', dataDir: dir().path, users: { people } },
      model: { url: `http://127.0.0.1:${model.port}`, name: 'm', key: 'k' },
    },
    { bus: new AwaitingBus(), logger: new MemoryLogger(), clock: () => at },
  );

const send = (path: string, input: object, by = LEADER, at = T1) => {
  const [module = '', uc = ''] = path.split('.');
  return appAt(at).dispatchByName(
    module,
    { uc, input },
    new UserCaller({ uuid: by }),
    testTrace(),
  );
};
const act = async <T = unknown>(path: string, input: object, at = T1) =>
  expectOk(await send(path, input, LEADER, at)) as T;

const register = async (name: string) =>
  (
    await act<{ polisId: string }>(
      'polis.registerPolis',
      { name, leaderId: LEADER, basis: 'своё дело' },
      T0,
    )
  ).polisId;
const accept = (polisId: string, personId: string, voice: boolean) =>
  act('polis.acceptMember', { polisId, personId, voice, basis: 'ведёт' }, T0);

let u7: string;
let gis: string;
let projectId: string;
beforeEach(async () => {
  model = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => {
      const content = JSON.stringify({ topic: 'Вход', phrase: 'Войти можно' });
      return Response.json({ choices: [{ message: { content } }] });
    },
  });
  [u7, gis] = [await register('u7-dev'), await register('gis-expert')];
  await accept(u7, VERA, true);
  await accept(u7, MARAT, true);
  await act(
    'polis.addOrganizer',
    { polisId: u7, personId: MARAT, basis: 'помогает' },
    T0,
  );
  // В новом полисе руководитель проекта — член без голоса.
  await accept(gis, VERA, false);
  const plan = { polisId: u7, name: 'polis', result: 'Есть', managerId: VERA };
  ({ projectId } = await act('projects.createProject', plan, T0));
});
afterEach(() => model.stop(true));

/** Правка со сроком и принятая стадия — и вторая, ещё не начатая. */
const work = async () => {
  const change = { projectId, due: '2027-06-01' };
  await act('projects.changeProject', change, T0);
  const plan = { result: 'Текст', check: 'Прочесть' };
  for (const name of ['Замысел', 'Показ']) {
    await act('projects.addStage', { projectId, name, ...plan }, T0);
  }
  const first = { projectId, stage: 1 };
  await act('projects.startStage', first, T0);
  const sent = { ...first, ready: 'Текст', where: 'docs' };
  await act('projects.submitStage', sent, T0);
  const said = { ...first, words: 'Да', basis: 'own' };
  await act('projects.acceptStage', said, T0);
};

/** Час работы: сессия принята, затихла и записана в «Труд». */
const labor = async () => {
  const line = (minutes: number, fields: object) =>
    `${JSON.stringify({
      ...{ uuid: `строка-${minutes}`, cwd: '/w/polis' },
      timestamp: new Date(T0 + minutes * MINUTE).toISOString(),
      ...fields,
    })}\n`;
  const input = { file_path: '/w/polis/a.ts' };
  const content = [
    { type: 'text', text: 'починил' },
    { type: 'tool_use', name: 'Edit', input },
  ];
  const human = { type: 'user', origin: { kind: 'human' } };
  const text = [
    line(0, { ...human, message: { content: 'почини вход' } }),
    line(10, { type: 'assistant', message: { content } }),
    line(11, { ...human, message: { content: 'спасибо' } }),
  ].join('');
  const session = { agent: 'claude-code', session: 's-1', file: 's-1.jsonl' };
  const projects = [{ dir: '/w/polis', project: 'u7-dev/polis' }];
  const part = { ...session, from: 0, text, projects };
  await act('artifacts.acceptSessionPart', part, T0 + 20 * MINUTE);
  await appAt(T0 + HOUR).runJobs();
};

const reason = 'Делает его уже gis-expert';
const transfer = (polisId = gis, by = LEADER) =>
  send('projects.transferProject', { projectId, polisId, reason }, by);

type Records = { readonly records: readonly object[] };
const history = async () =>
  (await act<Records>('history.getHistory', { objectId: projectId })).records;

describe('App: проект передан другому полису', () => {
  it('стадии, приёмка, история и «Труд» при нём; полис, адрес и списки — новые', async () => {
    await work();
    await labor();
    const period = { projectId, from: T0, to: T1 };
    const state = async () => ({
      project: await act<object>('projects.getProject', { projectId }),
      own: await act<object[]>('projects.listProjects', { polisId: u7 }),
      next: await act<object[]>('projects.listProjects', { polisId: gis }),
      open: await act<object[]>('projects.listOpenProjects', {}),
      works: await act<object[]>('labor.listWork', { projectId }),
      labor: await act<object>('labor.getProjectWork', period),
      records: await history(),
    });
    const before = await state();
    expect(before.project).toMatchObject({
      ...{ due: '2027-06-01', manager: vera },
      stages: [{ state: 'accepted' }, { state: 'next' }],
    });
    expect(before.works).toHaveLength(1);
    expect(before.own).toHaveLength(1);
    expect(before.next).toEqual([]);
    expect(before.open).toMatchObject([{ address: 'u7-dev/polis' }]);

    expect(expectOk(await transfer())).toEqual({});

    const after = await state();
    const polis = { polisId: gis, name: 'gis-expert' };
    expect(after).toEqual({
      ...before,
      project: { ...before.project, polis },
      own: [],
      next: before.own,
      open: [{ ...before.open[0], address: 'gis-expert/polis' }],
      records: [
        ...before.records,
        {
          ...{ kind: 'changed', no: before.records.length + 1, at: T1 },
          ...{ by: leader, reason: { text: reason, at: T1 }, polis },
          was: { polis: { polisId: u7, name: 'u7-dev' } },
        },
      ],
    });
  });

  it('права — по новому полису, а прежнее имя в прежнем свободно', async () => {
    const change = (by: string, name: string) =>
      send('projects.changeProject', { projectId, name }, by);
    expectOk(await change(MARAT, 'polis-app'));
    expectErr(await transfer(gis, MARAT), 'ACCESS_DENIED');

    expectOk(await transfer());

    expectErr(await change(MARAT, 'портал'), 'ACCESS_DENIED');
    expectOk(await change(LEADER, 'портал'));
    for (const name of ['polis', 'polis-app']) {
      const plan = { name, result: 'Есть', managerId: LEADER };
      await act('projects.createProject', { polisId: u7, ...plan });
      const again = { polisId: gis, ...plan };
      expectErr(
        await send('projects.createProject', again),
        'PROJECT_NAME_TAKEN',
      );
    }
  });

  it('из компании в её отдел и обратно; имена в записях — на день передачи', async () => {
    const { polisId: team } = await act<{ polisId: string }>(
      'polis.foundPolis',
      {
        ...{ parentId: u7, kind: 'department', name: 'Продукты' },
        ...{ leaderId: LEADER, basis: 'делаем продукты' },
      },
    );
    expectErr(await transfer(team), 'PROJECT_MANAGER_NOT_MEMBER');
    await accept(team, VERA, false);

    expectOk(await transfer(team));
    await act('polis.renamePolis', { polisId: team, name: 'Мастерская' });
    expectOk(await transfer(u7));

    const own = { polisId: u7, name: 'u7-dev' };
    expect((await history()).slice(1)).toMatchObject([
      { polis: { polisId: team, name: 'Продукты' }, was: { polis: own } },
      { polis: own, was: { polis: { polisId: team, name: 'Мастерская' } } },
    ]);
  });

  it('причину исправляет автор: в истории обе', async () => {
    expectOk(await transfer());
    const text = 'Его делает gis-expert';
    const fixed = { projectId, record: 2, field: 'reason', text };
    expectErr(
      await send('projects.correctWords', fixed, VERA),
      'ACCESS_DENIED',
    );
    await act('projects.correctWords', fixed, T1 + 1);

    expect((await history())[1]).toMatchObject({
      polis: { polisId: gis, name: 'gis-expert' },
      reason: { text, at: T1 + 1, previous: [{ text: reason, at: T1 }] },
    });
  });
});

/** Запись `changed`, какой её ждёт приложение на теге `v0.7.0`: копия схемы. */
const Changes = {
  name: v.optional(v.string()),
  result: v.optional(v.string()),
  customer: v.optional(v.nullable(v.string())),
  due: v.optional(v.nullable(v.string())),
};
const Edition = { text: v.string(), at: v.number() };
const OldChanged = v.object({
  kind: v.literal('changed'),
  no: v.number(),
  at: v.number(),
  by: v.optional(
    v.object({ personId: v.string(), name: v.optional(v.string()) }),
  ),
  app: v.optional(v.string()),
  ...Changes,
  reason: v.optional(
    v.object({ ...Edition, previous: v.optional(v.array(v.object(Edition))) }),
  ),
  was: v.object(Changes),
});

describe('App: приложение на прежнем теге', () => {
  it('v0.7.0 читает передачу как правку проекта: причина есть, полисов не видит', async () => {
    await act('projects.changeProject', { projectId, name: 'портал' });
    expectOk(await transfer());

    const [, changed, transferred] = await history();

    // Прежняя запись новых полей не получила.
    const head = { kind: 'changed', at: T1, by: leader };
    const renamed = { ...head, no: 2, name: 'портал', was: { name: 'polis' } };
    expect(changed).toEqual(renamed);
    expect(v.parse(OldChanged, changed)).toEqual(renamed as never);
    expect(v.parse(OldChanged, transferred)).toEqual({
      ...{ ...head, kind: 'changed', no: 3, was: {} },
      reason: { text: reason, at: T1 },
    });
  });
});
