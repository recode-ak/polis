import { beforeEach, describe, expect, it } from 'bun:test';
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

// Чем кончилось дело — приложение целиком, данные на диске. Каждый шаг — новое
// приложение, как новый процесс.

const dir = useTempDir('app-cancel-');
const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2027, 0, 11);
/** Нурболат ведёт компанию, Вера — команду внутри неё; Гульнара — заказчица. */
const [LEADER, VERA, GULNARA] = [
  testUuid('nurbolat'),
  testUuid('vera'),
  testUuid('gulnara'),
];
const leader = { personId: LEADER, name: 'Нурболат' };
const vera = { personId: VERA, name: 'Вера' };
const gulnara = { personId: GULNARA, name: 'Гульнара' };
const people = [leader, vera, gulnara].map(({ personId, name }, at) =>
  person({ uuid: personId, name, telegramId: 1001 + at }),
);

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

const basis = 'так решили';
const reason = 'Завели по ошибке';
const words = 'Показали врачам, запись работает';

let company: string;
let team: string;
beforeEach(async () => {
  now = T0;
  const made = { name: 'u7-dev', leaderId: LEADER, basis };
  ({ polisId: company } = await act('polis.registerPolis', made));
  ({ polisId: team } = await act('polis.foundPolis', {
    ...{ parentId: company, kind: 'project', name: 'Клиника', basis },
    leaderId: VERA,
  }));
  await act('polis.acceptMember', {
    ...{ polisId: company, personId: VERA, voice: false, basis },
  });
});

const goal = async (name: string) => {
  const input = { polisId: company, name, result: 'Готово', managerId: VERA };
  const made = await act('projects.createProject', input);
  return (made as { projectId: string }).projectId;
};
const project = async () => {
  const input = { polisId: company, ownPolisId: team, name: 'Приложение' };
  const made = await act('projects.createProject', { ...input, result: 'Р' });
  return (made as { projectId: string }).projectId;
};
const addStage = (projectId: string) => {
  const plan = { name: 'Показ', result: 'Экран', check: 'Открыть' };
  return act('projects.addStage', { projectId, ...plan }, VERA);
};
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
const get = async (projectId: string) =>
  plain(await act('projects.getProject', { projectId }));
const list = async () =>
  plain(await act('projects.listProjects', { polisId: company }));
const history = async (objectId: string) => {
  const answer = await act<{ records: object[] }>('history.getHistory', {
    objectId,
  });
  return plain(answer.records);
};
const FILE = 'projects.project.json';
const stored = () => Bun.file(dir().file(FILE)).json();

describe('App: отмена', () => {
  it('отменённое отличимо от остановленного: в деле, в списке, в истории и на диске', async () => {
    const twin = await goal('Дубль');
    const till = await goal('Касса');
    now = T0 + DAY;
    await act('projects.cancelProject', { projectId: twin, reason });
    await act('projects.stopProject', { projectId: till, reason });

    const at = T0 + DAY;
    const stopped = { by: leader, at, reason: { text: reason, at } };
    const cancelled = { ...stopped, cancelled: true };
    const ends = [
      [twin, cancelled],
      [till, stopped],
    ] as const;
    for (const [projectId, closed] of ends) {
      const seen = await get(projectId);
      expect(seen.state).toBe('stopped');
      expect(seen.closed).toEqual(closed);
      const record = (await history(projectId)).at(-1);
      expect(record).toEqual({ kind: 'stopped', no: 2, ...closed });
    }
    const listed: { closed: object }[] = await list();
    expect(listed.map((one) => one.closed)).toEqual([cancelled, stopped]);
    const [first, second] = await stored();
    expect(first.closed.cancelled).toBe(true);
    expect(second.closed).not.toHaveProperty('cancelled');
  });

  it('проект отменяет организатор его полиса, а не компании; повтор — «уже отменён»', async () => {
    const projectId = await project();
    const input = { projectId, reason };
    expectErr(await send('projects.cancelProject', input), 'ACCESS_DENIED');
    await act('projects.cancelProject', input, VERA);

    const again = await send('projects.cancelProject', input, VERA);
    const { payload } = expectErr(again, 'PROJECT_CLOSED');
    expect(payload).toEqual({ state: 'stopped', cancelled: true });
    expect(await history(projectId)).toHaveLength(2);
  });

  it('причину отмены исправляет автор: и в деле, и в истории', async () => {
    const projectId = await goal('Дубль');
    await act('projects.cancelProject', { projectId, reason });
    const fix = { projectId, record: 2, field: 'reason', text: 'Дубль кассы' };
    expectErr(await send('projects.correctWords', fix, VERA), 'ACCESS_DENIED');
    await act('projects.correctWords', fix);

    const fixed = { text: 'Дубль кассы', previous: [{ text: reason }] };
    const { closed } = await get(projectId);
    expect(closed).toMatchObject({ cancelled: true, reason: fixed });
    const records = await history(projectId);
    expect(records[1]).toMatchObject({ cancelled: true, reason: fixed });
  });
});

describe('App: выполнен без стадий', () => {
  it('принимающая называет, что приняли; без слов — отказ с выходом', async () => {
    const projectId = await project();
    const joined = { polisId: team, personId: GULNARA };
    await act('polis.addParticipant', joined, VERA);
    const named = { projectId, acceptorId: GULNARA, reason };
    await act('projects.assignAcceptor', named, VERA);

    const bare = await send('projects.completeProject', { projectId }, GULNARA);
    const { payload } = expectErr(bare, 'PROJECT_STAGES_NOT_ACCEPTED');
    expect(payload).toEqual({ accepted: 0, total: 0 });
    expect(await get(projectId)).toMatchObject({ state: 'open' });

    await act('projects.completeProject', { projectId, words }, GULNARA);
    const { state, closed } = await get(projectId);
    const said = { by: gulnara, at: T0, words: { text: words, at: T0 } };
    expect([state, closed]).toEqual(['completed', said]);
    const last = (await history(projectId)).at(-1);
    expect(last).toEqual({ kind: 'completed', no: 3, ...said });
  });

  it('непринятую стадию слова не обходят; убрали её — можно', async () => {
    const projectId = await goal('Сайт');
    await addStage(projectId);
    const done = { projectId, words };
    const early = await send('projects.completeProject', done);
    const { payload } = expectErr(early, 'PROJECT_STAGES_NOT_ACCEPTED');
    expect(payload).toEqual({ accepted: 0, total: 1 });

    const gone = { projectId, stage: 1, reason };
    await act('projects.removeStage', gone);
    await act('projects.completeProject', done);
    expect(await get(projectId)).toMatchObject({
      ...{ state: 'completed', closed: { words: { text: words } } },
      ...{ progress: { total: 0, removed: 1 } },
    });
  });
});

/** Ответы, какими их ждёт приложение на теге `v0.9.0`: короткая копия схем. */
const Person = v.object({ personId: v.string(), name: v.optional(v.string()) });
const Said = v.object({ text: v.string(), at: v.number() });
const OldDeal = v.object({
  ...{ projectId: v.string(), name: v.string(), manager: Person },
  state: v.picklist(['open', 'completed', 'stopped']),
  closed: v.optional(
    v.object({ by: Person, at: v.number(), reason: v.optional(Said) }),
  ),
});
const oldHead = { no: v.number(), at: v.number(), by: Person };
const OldRecord = v.variant('kind', [
  v.object({ kind: v.literal('completed'), ...oldHead }),
  v.object({ kind: v.literal('stopped'), ...oldHead, reason: Said }),
]);

describe('App: чем кончилось дело и прежний тег', () => {
  it('v0.9.0 читает отменённое остановленным, закрытое словами — выполненным', async () => {
    const twin = await goal('Дубль');
    const poll = await goal('Опрос');
    await act('projects.cancelProject', { projectId: twin, reason });
    await act('projects.completeProject', { projectId: poll, words });

    const why = { by: leader, at: T0, reason: { text: reason, at: T0 } };
    const deals = [await get(twin), await get(poll)];
    for (const answers of [deals, await list()]) {
      const seen = v.parse(v.array(OldDeal), answers);
      expect(seen.map(({ state, closed }) => [state, closed])).toEqual([
        ['stopped', why],
        ['completed', { by: leader, at: T0 }],
      ]);
    }
    const last = [(await history(twin))[1], (await history(poll))[1]];
    expect(v.parse(v.array(OldRecord), last)).toEqual([
      { kind: 'stopped', no: 2, ...why },
      { kind: 'completed', no: 2, by: leader, at: T0 },
    ]);
  });

  it('прежний остановленный так и остался остановленным: чтение строку не переписывает', async () => {
    const projectId = testUuid('old');
    // Строка — из `projects.project.json` кода `v0.9.0`, id свои.
    const old = {
      ...{ uuid: projectId, createdAt: T0, updatedAt: T0, version: 2 },
      ...{ polisId: company, name: 'polis', result: 'Работает' },
      ...{ managerId: VERA, formerNames: [], dueMoves: 0, state: 'stopped' },
      ...{ stages: [], dropped: [], stageDueMoves: 0, addedAfterStart: 0 },
      lastRecord: 2,
      closed: {
        ...{ record: 2, by: LEADER, at: T0 },
        reason: { text: 'Нет денег', at: T0 },
      },
    };
    await Bun.write(dir().file(FILE), JSON.stringify([old]));

    const { state, closed } = await get(projectId);
    expect(state).toBe('stopped');
    expect(closed).toEqual({
      ...{ by: leader, at: T0, reason: { text: 'Нет денег', at: T0 } },
    });
    expect(await stored()).toEqual([old]);
  });
});
