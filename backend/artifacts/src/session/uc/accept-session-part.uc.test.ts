import { beforeEach, describe, expect, it } from 'bun:test';
import { ArtifactsModuleDef } from '@polis/domain/artifacts';
import {
  FindProjectsByReposUcDef,
  ProjectsModuleDef,
} from '@polis/domain/projects/contract';
import { CoreErrors, ok, UserCaller } from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  StubFacade,
  TEST_TRACE,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import { MemoryOpenTurns } from '../../infra/memory-open-turns';
import { sessionReaders } from '../../infra/session-readers';
import { noModel } from '../session.fixture';
import { SessionRepoFake } from '../session.repo.fake';
import { AcceptSessionPartUc } from './accept-session-part.uc';

const [ANN, OLEG] = [testUuid('ann'), testUuid('oleg')];
const PROJECT = testUuid('project');
const NOW = Date.UTC(2027, 0, 11, 9);

const human = (minute: number) =>
  `${JSON.stringify({
    type: 'user',
    uuid: `u${minute}`,
    timestamp: new Date(NOW - 60_000 * (100 - minute)).toISOString(),
    cwd: '/w/polis',
    origin: { kind: 'human' },
    message: { content: `реплика ${minute}` },
  })}\n`;

let repo: SessionRepoFake;
let projects: StubFacade<typeof ProjectsModuleDef>;
let uc: AcceptSessionPartUc;
/** Первые строки, какие видел читатель. */
let heads: (string | undefined)[];
beforeEach(() => {
  heads = [];
  const reader = sessionReaders['claude-code'];
  repo = new SessionRepoFake();
  projects = new StubFacade(ProjectsModuleDef);
  projects.answer(FindProjectsByReposUcDef, ({ repos }) =>
    ok(
      repos
        .filter((said) => said === 'host.test/a/polis')
        .map((said) => ({ repo: said, projectId: PROJECT })),
    ),
  );
  const { app } = testAppContext({ at: NOW });
  uc = new AcceptSessionPartUc(
    {
      app,
      facades: new ModuleFacades([projects]),
      sessionRepo: repo,
      readers: {
        ...sessionReaders,
        'claude-code': {
          read: (text, head) => {
            heads.push(head);
            return reader.read(text, head);
          },
        },
      },
      openTurns: new MemoryOpenTurns(),
      model: noModel,
    },
    ArtifactsModuleDef,
  );
});

const input = {
  agent: 'claude-code',
  session: 's-1',
  file: 's-1.jsonl',
  from: 0,
  text: human(1) + human(2) + human(3),
  repos: [
    { dir: '/w/polis', repo: 'host.test/a/polis' },
    { dir: '/w/copy', repo: 'host.test/a/polis' },
    { dir: '/w/alien', repo: 'host.test/b/alien' },
    { dir: '/w/notes', repo: '' },
  ],
} as const;
const accept = (part: object = {}, by = ANN) =>
  uc.handle(
    { ...input, ...part } as never,
    new UserCaller({ uuid: by }),
    TEST_TRACE,
  );

describe('AcceptSessionPartUc', () => {
  it('сессия — того, кто зовёт; следующая часть ложится в неё же', async () => {
    const { next } = expectOk(await accept());
    expect(next).toBe(Buffer.byteLength(input.text));
    expectOk(await accept({ from: next, text: human(4) }));

    expect(repo.saved.map(({ uuid }) => uuid)).toEqual([
      repo.saved[0]?.uuid as string,
      repo.saved[0]?.uuid as string,
    ]);
    expect(repo.saved[1]).toMatchObject({
      personId: ANN,
      agent: 'claude-code',
      session: 's-1',
      turns: [{ line: 'u1' }, { line: 'u2' }, { line: 'u3' }],
    });
  });

  it('у другого человека та же сессия — своя, а ходы первого — известные', async () => {
    expectOk(await accept());
    const res = expectOk(await accept({}, OLEG));
    expect(res).toMatchObject({ turns: [], dropped: { known: 2 } });
    expect(repo.saved.map(({ personId }) => personId)).toEqual([ANN, OLEG]);
  });

  it('незаконченный ход помнится у своего файла: чужая часть с того же байта — отказ', async () => {
    const { kept, next } = expectOk(await accept());
    const more = { from: next, text: human(4) };
    for (const part of [{ session: 's-2' }, { file: 'agent-1.jsonl' }]) {
      const wrong = await accept({ ...more, ...part });
      expect(expectErr(wrong, 'SESSION_WRONG_FROM').payload.next).toBe(0);
    }
    expectErr(await accept(more, OLEG), 'SESSION_WRONG_FROM');
    expect(expectOk(await accept(more)).kept).toBe(next);
    expect(kept).toBeLessThan(next);
  });

  it('первая строка файла доходит до читателя', async () => {
    expectOk(await accept({ head: '{"cwd":"/w/polis"}' }));
    expect(heads).toEqual(['{"cwd":"/w/polis"}']);
  });

  it('спрашивает о каждом адресе один раз', async () => {
    expectOk(await accept());
    expect(projects.received.map(({ input }) => input)).toEqual([
      { repos: ['host.test/a/polis', 'host.test/b/alien', ''] },
    ]);
  });

  it('часть не с того места — отказ, ничего не записано', async () => {
    const wrong = expectErr(await accept({ from: 5 }), 'SESSION_WRONG_FROM');
    expect(wrong.payload).toEqual({ kept: 0, next: 0 });
    expect(repo.saved).toEqual([]);
  });

  it('«Проекты» отказали — отказ как есть, ничего не записано', async () => {
    projects.answer(FindProjectsByReposUcDef, () =>
      CoreErrors.SERVER_INTERNAL.err(),
    );
    expectErr(await accept(), 'SERVER_INTERNAL');
    expect(repo.saved).toEqual([]);
  });

  it('имя — без каталога, байт — целый от нуля, пределы — по договору', async () => {
    const repos = (count: number, address = 'a') =>
      Array.from({ length: count }, (_, i) => ({
        dir: `/w/${i}`,
        repo: address,
      }));
    const wrong = [
      { file: '-w-polis/s-1.jsonl' },
      { session: 'моя сессия' },
      { file: 'f'.repeat(201) },
      { from: -1 },
      { from: 0.5 },
      { repos: repos(201) },
      { repos: repos(1, 'a'.repeat(301)) },
      { repos: [{ dir: 'w/polis', repo: 'a' }] },
      { text: 'a'.repeat(8 * 1024 * 1024 + 1) },
      { note: 'x' },
    ];
    for (const part of wrong) expectErr(await accept(part), 'INPUT_VALIDATION');
    expect(repo.saved).toEqual([]);
    const edge = {
      file: 'f'.repeat(200),
      repos: repos(200, 'a'.repeat(300)),
      head: '{}',
      text: 'a'.repeat(8 * 1024 * 1024),
    };
    expectOk(await accept(edge));
  });
});
