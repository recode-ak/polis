import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { DisconnectRepoUc } from './disconnect-repo.uc';
import {
  ALIEN,
  as,
  LEADER,
  noText,
  OLEG,
  oneLine,
  POLIS,
  PROJECT,
  ProjectUcStand,
  REJECTED_FIELDS,
  REPO,
  repo,
  T0,
  T1,
  VERA,
} from './project-uc.fixture';

let stand: ProjectUcStand;
let uc: DisconnectRepoUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new DisconnectRepoUc(stand.deps, stand.module);
});

/** Проект Веры, где репозиторий подключён. */
const seed = () => {
  stand.seed();
  stand.given((p) => p.connectRepo(repo(), VERA, T0));
};

const VALID = {
  projectId: PROJECT,
  repo: 'https://github.com/recode-ak/polis/',
  reason: 'Переехали\nв другой',
};

const disconnect = (by = VERA, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('DisconnectRepoUc', () => {
  it.each([
    ['ведущий', VERA],
    ['руководитель, который проект не ведёт,', LEADER],
  ])(
    '%s отключил, хоть и назвал иначе: причина, автор и день',
    async (_, by) => {
      seed();

      expect(expectOk(await disconnect(by))).toEqual({});

      const project = stand.repo.restoredOrThrow(PROJECT);
      expect(project.details().repos).toEqual([]);
      expect(project.snapshot().records.at(-1)).toMatchObject({
        kind: 'repoDisconnected',
        at: T1,
        by,
        repo: REPO,
        reason: VALID.reason,
      });
      expect(stand.polis.received.map(({ input }) => input)).toEqual([
        { polisId: POLIS },
      ]);
      expect(stand.ctx.published).toEqual([]);
    },
  );

  it('свой день, автор или процент; ввод не того вида — отказ', async () => {
    seed();
    const rejected = [
      ...REJECTED_FIELDS,
      { extra: { repo: ' ' }, issue: noText('repo') },
      { extra: { repo: 'раз\nдва' }, issue: oneLine('repo') },
      { extra: { reason: ' ' }, issue: noText('reason') },
      { extra: { reason: undefined }, issue: noText('reason') },
    ];
    for (const { extra, issue } of rejected) {
      const res = await disconnect(VERA, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await disconnect(VERA, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('член компании, который проект не ведёт, — отказ права', async () => {
    seed();
    const res = await disconnect(OLEG);
    expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
      denyMessage:
        'Это может только руководитель этой компании или ведущий проекта.',
    });
    stand.expectNothingWritten();
  });

  it('адрес не разобрать — PROJECT_REPO_ADDRESS_INVALID', async () => {
    seed();
    const said = 'https://vera:secret@github.com/recode-ak/polis';
    const res = await disconnect(VERA, { repo: said });
    expectErr(res, 'PROJECT_REPO_ADDRESS_INVALID');
    stand.expectNothingWritten();
  });

  it('не подключён — PROJECT_REPO_NOT_CONNECTED', async () => {
    stand.seed();
    const { payload } = expectErr(
      await disconnect(),
      'PROJECT_REPO_NOT_CONNECTED',
    );
    expect(payload).toEqual({ repo: REPO });
    stand.expectNothingWritten();
  });

  it('постороннему — отказ права, каким бы ни был адрес', async () => {
    stand.seed();
    for (const said of [REPO, 'не адрес']) {
      expectErr(await disconnect(ALIEN, { repo: said }), 'ACCESS_DENIED');
    }
  });

  it('проект закрыт — PROJECT_CLOSED', async () => {
    seed();
    stand.given((p) => p.stop('так', LEADER, T0));
    const { payload } = expectErr(await disconnect(), 'PROJECT_CLOSED');
    expect(payload).toEqual({ state: 'stopped' });
    stand.expectNothingWritten();
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    seed();
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await disconnect(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await disconnect(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
