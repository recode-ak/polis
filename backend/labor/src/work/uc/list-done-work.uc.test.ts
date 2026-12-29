import { beforeEach, describe, expect, it } from 'bun:test';
import { LaborModuleDef, ListDoneWorkUcDef } from '@polis/domain/labor';
import {
  type Caller,
  type Identified,
  SensitiveMask,
  SystemCaller,
  UserCaller,
} from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  TEST_TRACE,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import { ANN, PROJECT, T0, workRow } from '../work.fixture';
import { WorkRepoFake } from '../work.repo.fake';
import { ListDoneWorkUc } from './list-done-work.uc';

const OTHER = testUuid('other');
const system = new SystemCaller<Identified>({
  ...{ module: 'reports', kind: 'useCase', name: 'listReports' },
});

let repo: WorkRepoFake;
beforeEach(() => {
  repo = new WorkRepoFake();
});
const ask = (input: object = {}, caller: Caller<Identified> = system) =>
  new ListDoneWorkUc(
    {
      app: testAppContext().app,
      facades: new ModuleFacades([]),
      workRepo: repo,
    },
    LaborModuleDef,
  ).handle(
    { projectIds: [PROJECT], from: T0, to: T0 + 100, ...input } as never,
    caller,
    TEST_TRACE,
  );
const ids = async (input?: object) =>
  expectOk(await ask(input))
    .map(({ workId }) => workId)
    .toSorted();
const named = (...names: string[]) =>
  names.map((name) => testUuid(name)).toSorted();

describe('ListDoneWorkUc', () => {
  it('чья, когда кончилась и записана, слова; подробностей и номера прежней стадии нет', async () => {
    const said = { topic: 'Меню', phrase: 'Короче', blocker: 'Нет текста' };
    const text = { ...said, details: 'искали' };
    repo.seed(workRow('a', T0, { stage: 4, text }));
    expect(expectOk(await ask())).toEqual([
      {
        ...{ workId: testUuid('a'), projectId: PROJECT, personId: ANN },
        ...{ endedAt: T0, recordedAt: T0 + 1, text: said },
      },
    ]);
  });

  it('О21, О27: без слов — нет; скрытая — есть, даже если слов не было', async () => {
    const hiddenAt = T0 + 9;
    repo.seed(
      workRow('told'),
      workRow('silent', T0, { text: undefined }),
      workRow('hidden', T0, { text: undefined, hiddenAt }),
    );
    expect(await ids()).toEqual(named('told', 'hidden'));
    const works = expectOk(await ask());
    const hidden = works.find(({ workId }) => workId === testUuid('hidden'));
    expect(hidden).toMatchObject({ hiddenAt, recordedAt: T0 + 1 });
    expect(hidden?.text).toBeUndefined();
  });

  it('названные дела, конец в промежутке: начало входит, конец — нет', async () => {
    repo.seed(
      workRow('before', T0 - 1),
      workRow('first', T0),
      workRow('last', T0 + 99, { projectId: OTHER }),
      workRow('after', T0 + 100),
      workRow('alien', T0, { projectId: testUuid('alien') }),
    );
    expect(await ids({ projectIds: [PROJECT, OTHER] })).toEqual(
      named('first', 'last'),
    );
    expect(await ids({ projectIds: [] })).toEqual([]);
  });

  it('по человеку: О21, О27 — его работа во всех делах, и скрытая; чужой и бессловесной нет', async () => {
    const mine = { projectIds: undefined, personId: ANN };
    const bob = { personId: testUuid('bob') };
    repo.seed(
      workRow('here'),
      workRow('there', T0 + 99, { projectId: OTHER }),
      workRow('hidden', T0, { text: undefined, hiddenAt: T0 + 9 }),
      workRow('silent', T0, { text: undefined }),
      workRow('his', T0, bob),
      workRow('before', T0 - 1),
      workRow('after', T0 + 100),
    );
    expect(await ids(mine)).toEqual(named('here', 'there', 'hidden'));
    expect(await ids({ ...mine, ...bob })).toEqual(named('his'));
    expect(await ids({ ...mine, personId: testUuid('no one') })).toEqual([]);
  });

  it('по id — когда бы ни кончилась; скрытая есть, бессловесной и незнакомой нет', async () => {
    repo.seed(
      workRow('here'),
      workRow('later', T0 + 500, { projectId: OTHER }),
      workRow('hidden', T0, { text: undefined, hiddenAt: T0 + 9 }),
      workRow('silent', T0, { text: undefined }),
      workRow('unasked'),
    );
    const workIds = named('here', 'later', 'hidden', 'silent', 'no');
    const byId = { projectIds: undefined, workIds };
    expect(await ids({ ...byId, from: undefined, to: undefined })).toEqual(
      named('here', 'later', 'hidden'),
    );
    expect(await ids(byId)).toEqual(named('here', 'hidden'));
  });

  it.each([
    ['ни дел, ни человека', { projectIds: undefined }],
    ['и дела, и человек', { personId: ANN }],
    ['дел ноль, и человек', { projectIds: [], personId: ANN }],
    ['и дела, и id', { workIds: [testUuid('a')] }],
    ['без начала', { from: undefined }],
    ['без конца', { to: undefined }],
  ])('%s — вход не годится', async (_, input) => {
    expectErr(await ask(input), 'INPUT_VALIDATION');
  });

  it('в журнал операций слова не попадают, остальное — как есть', async () => {
    repo.seed(
      workRow('a', T0, {
        text: { topic: 'Меню', phrase: 'Короче', blocker: 'Нет' },
      }),
    );
    const works = expectOk(await ask());
    expect(works).toHaveLength(1);
    expect(new SensitiveMask().apply(ListDoneWorkUcDef.output, works)).toEqual(
      works.map((work) => ({ ...work, text: '[redacted]' })),
    );
  });

  it('человеку не отвечает', async () => {
    const ann = new UserCaller<Identified>({ uuid: ANN });
    expectErr(await ask({}, ann), 'UNAUTHORIZED');
  });
});
