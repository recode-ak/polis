import { beforeEach, describe, expect, it } from 'bun:test';
import {
  ArtifactsModuleDef,
  ParseQuietSessionsJobDef,
  ProjectDirs,
  SessionAr,
  SessionPart,
} from '@polis/domain/artifacts';
import {
  GetProjectUcDef,
  ProjectErrors,
  ProjectsModuleDef,
} from '@polis/domain/projects/contract';
import { err, ok, type Result } from 'dmg-core';
import { ModuleFacades, Trace } from 'dmg-core/app';
import {
  expectOk,
  StubFacade,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import { MemoryOpenTurns } from '../../infra/memory-open-turns';
import { sessionReaders } from '../../infra/session-readers';
import type { LanguageModel } from '../language-model';
import { sessionRow } from '../session.fixture';
import { SessionRepoFake } from '../session.repo.fake';
import { ParseQuietSessionsJob } from './parse-quiet-sessions.job';

const MINUTE = 60_000;
const T0 = Date.UTC(2027, 0, 11, 9);
const NOW = T0 + 60 * MINUTE;
const POLIS = testUuid('polis');
const SCHOOL = testUuid('school');
const ANSWER = { topic: 'Вход', phrase: 'Войти снова можно' };

const named = new ProjectDirs(
  [
    { dir: '/w/polis', project: 'polis' },
    { dir: '/w/school', project: 'school' },
  ],
  [
    { address: 'polis', projectId: POLIS },
    { address: 'school', projectId: SCHOOL },
  ],
);

/** Часть файла: ход на каждый проект, последний остаётся открытым. */
const part = (file: string, ...dirs: string[]) => {
  const lines = [...dirs, 'polis'].map((dir, offset) => ({
    offset,
    line: `${file}-${offset}`,
    at: T0 + offset * MINUTE,
    reply: { source: 'human', text: `поправь ${dir}` } as const,
    answers: [`готово ${dir}`],
    actions: [{ path: `/w/${dir}/a.ts`, kind: 'edit' } as const],
  }));
  return new SessionPart({
    agent: 'claude-code',
    file,
    from: 0,
    read: { lines, end: lines.length, broken: [] },
    dirs: named,
  });
};

const session = (name: string, ...dirs: string[]) => {
  const ar = expectOk(
    SessionAr.create(
      {
        uuid: testUuid(name),
        personId: testUuid('ann'),
        agent: 'claude-code',
        session: name,
      },
      T0,
    ),
  );
  expectOk(ar.accept(part(name, ...dirs), [], T0));
  return ar;
};

let repo: SessionRepoFake;
let projects: StubFacade<typeof ProjectsModuleDef>;
let ctx: ReturnType<typeof testAppContext>;
let asked: { instructions: string; text: string }[];
let answer: (text: string) => Promise<Result<unknown, string>>;
const model: LanguageModel = {
  name: 'm-1',
  askJson: (instructions, text) => {
    asked.push({ instructions, text });
    return answer(text);
  },
};

beforeEach(() => {
  repo = new SessionRepoFake();
  asked = [];
  answer = async () => ok(ANSWER);
  projects = new StubFacade(ProjectsModuleDef);
  projects.answer(
    GetProjectUcDef,
    ({ projectId }) =>
      ok({
        name: projectId === POLIS ? 'Полис' : 'Школа',
        result: 'Сайт работает',
      }) as never,
  );
});

const run = async (at = NOW) => {
  ctx = testAppContext({ at });
  const job = new ParseQuietSessionsJob(
    {
      app: ctx.app,
      facades: new ModuleFacades([projects]),
      sessionRepo: repo,
      readers: sessionReaders,
      openTurns: new MemoryOpenTurns(),
      model,
    },
    ArtifactsModuleDef,
  );
  return expectOk(await job.handle(Trace.forJob(ParseQuietSessionsJobDef)));
};
const stored = (name = 's') =>
  repo.restored(testUuid(name))?.snapshot().chunks ?? [];

describe('ParseQuietSessionsJob', () => {
  it('у каждого проекта свой кусок: модель видит только его слова и чей он', async () => {
    repo.seed(session('s', 'polis', 'school').snapshot());
    expect((await run()).failed).toBe(0);

    expect(asked.map(({ text }) => text)).toEqual([
      'Проект: Полис\n\nЧто он обещает: Сайт работает\n\nЧеловек: поправь polis\n\nАгент: готово polis',
      'Проект: Школа\n\nЧто он обещает: Сайт работает\n\nЧеловек: поправь school\n\nАгент: готово school',
    ]);
    // Без слова JSON в указаниях JSON-режим у части моделей не включается.
    expect(asked[0]?.instructions).toContain('JSON');
    expect(
      stored().map(({ projectId, parsed }) => [projectId, parsed]),
    ).toEqual(
      [POLIS, SCHOOL].map((id) => [
        id,
        { at: NOW, model: 'm-1', text: ANSWER },
      ]),
    );
    expect(new Set(stored().map(({ uuid }) => uuid)).size).toBe(2);
  });

  it('запись агента модель видит отдельно от разговора', async () => {
    const ar = session('s', 'polis').snapshot();
    const note = { projectId: POLIS, text: 'Войти можно.', takenAt: T0 };
    repo.seed({ ...ar, turns: ar.turns.map((turn) => ({ ...turn, note })) });
    await run();
    expect(asked[0]?.text).toContain(
      '\n\nЗапись агента: Войти можно.\n\nРазговор:\n\nЧеловек: поправь polis',
    );
  });

  it('модель видит темы этого проекта за 14 дней — и из других сессий', async () => {
    const told = (name: string, topic: string, at: number) => {
      const state = sessionRow(name);
      const chunks = state.chunks.map((chunk) => ({
        ...chunk,
        projectId: name === 'alien' ? SCHOOL : POLIS,
        parsed: { at, model: 'm', text: { topic, phrase: 'Готово' } },
      }));
      return { ...state, chunks };
    };
    const fortnight = 14 * 24 * 60 * MINUTE;
    repo.seed(
      session('s', 'polis').snapshot(),
      told('new', 'Меню', NOW - 1),
      told('edge', 'Выкатка', NOW - fortnight),
      told('old', 'Забытое', NOW - fortnight - 1),
      told('alien', 'Уроки', NOW - 1),
    );
    await run();
    expect(asked[0]?.text).toContain(
      'Прежние темы проекта:\n- Меню\n- Выкатка\n\nЧеловек: ',
    );
    expect(asked[0]?.text).not.toMatch(/Забытое|Уроки/);
  });

  it('всё разобрано или ещё идёт — прогон пуст', async () => {
    repo.seed(session('s', 'polis').snapshot());
    expect(await run(T0 + 29 * MINUTE)).toEqual({ processed: 0, failed: 0 });
    await run();
    expect(await run()).toEqual({ processed: 0, failed: 0 });
    expect(asked).toHaveLength(1);
  });

  it('не ответила или ответила не так — кусок отложен, причина в логе без слов', async () => {
    repo.seed(session('s', 'polis').snapshot());
    const failures: [Result<unknown, string>, string][] = [
      [err('код 503'), 'код 503'],
      [ok({ topic: 'тайна' }), 'не по схеме: phrase'],
    ];
    let at = NOW;
    for (const [i, [res, reason]] of failures.entries()) {
      answer = async () => res;
      await run(at);
      const [chunk] = stored();
      expect(chunk?.parsed).toBeUndefined();
      expect(chunk?.retry?.tries).toBe(i + 1);
      const log = JSON.stringify(ctx.logs);
      expect(log).toContain(reason);
      expect(log).toContain(chunk?.uuid as string);
      expect(log).not.toMatch(/тайна|поправь|готово/);
      at = chunk?.retry?.at ?? 0;
    }
    await run(at - 1);
    expect(asked).toHaveLength(2);
    answer = async () => ok(ANSWER);
    await run(at);
    expect(stored()[0]?.parsed?.text).toEqual(ANSWER);
  });

  it('пока модель думала, пришла новая часть — целы и она, и ответ', async () => {
    repo.seed(session('s', 'polis').snapshot());
    answer = async () => {
      const ar = (await repo.findById(testUuid('s'))) as SessionAr;
      expectOk(ar.accept(part('other', 'school'), [], NOW));
      await repo.save(ar);
      return ok(ANSWER);
    };
    expect((await run()).failed).toBe(0);
    expect(stored()[0]?.parsed?.text).toEqual(ANSWER);
    expect(repo.restored(testUuid('s'))?.turnKeys()).toHaveLength(2);
  });

  it('сбой одного куска другой не держит: проект не прочёлся', async () => {
    repo.seed(
      session('s', 'polis', 'school').snapshot(),
      session('t', 'school').snapshot(),
    );
    projects.answer(GetProjectUcDef, ({ projectId }) =>
      projectId === POLIS
        ? ProjectErrors.NOT_FOUND.err({ projectId })
        : (ok({ name: 'Школа', result: 'Сайт' }) as never),
    );
    expect((await run()).failed).toBe(1);
    const parsed = [...stored('s'), ...stored('t')].map((c) => !!c.parsed);
    expect(parsed).toEqual([false, true, true]);
    expect(stored()[0]?.retry).toBeUndefined();
  });

  it('нарезка не записалась — модель о ней не спрашивают', async () => {
    repo.seed(session('s', 'polis').snapshot());
    repo.failOn(testUuid('s'));
    expect((await run()).failed).toBe(1);
    expect(asked).toEqual([]);
  });

  it('файлов проекта не касались — модель не зовётся', async () => {
    const ar = session('s', 'polis').snapshot();
    const turns = ar.turns.map((turn) => ({ ...turn, touched: false }));
    repo.seed({ ...ar, turns });
    await run();
    expect(asked).toEqual([]);
    expect(stored()[0]?.parsed).toEqual({ at: NOW });
  });
});
