import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { ConnectRepoUc } from './connect-repo.uc';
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
let uc: ConnectRepoUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new ConnectRepoUc(stand.deps, stand.module);
});

const VALID = {
  projectId: PROJECT,
  repo: 'git@github.com:Recode-AK/Polis.git',
};

const connect = (by = VERA, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

describe('ConnectRepoUc', () => {
  it.each([
    ['ведущий', VERA],
    ['руководитель, который проект не ведёт,', LEADER],
  ])('%s подключил: адрес в одном виде, автор — он', async (_, by) => {
    stand.seed();

    expect(expectOk(await connect(by))).toEqual({});

    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.details().repos).toEqual([{ repo: REPO, by, at: T1 }]);
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
    expect(stand.ctx.published).toEqual([]);
  });

  it('свой день, автор или процент; ввод не того вида — отказ', async () => {
    stand.seed();
    const rejected = [
      ...REJECTED_FIELDS,
      { extra: { repo: ' ' }, issue: noText('repo') },
      { extra: { repo: 'раз\nдва' }, issue: oneLine('repo') },
    ];
    for (const { extra, issue } of rejected) {
      const res = await connect(VERA, extra);
      expect(expectErr(res, 'INPUT_VALIDATION').payload.issues).toEqual([
        issue,
      ]);
    }
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND', async () => {
    const projectId = testUuid('missing');
    const res = await connect(VERA, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
  });

  it('член компании, который проект не ведёт, — отказ права', async () => {
    stand.seed();
    const res = await connect(OLEG);
    expect(expectErr(res, 'ACCESS_DENIED').payload).toMatchObject({
      denyMessage:
        'Это может только руководитель этой компании или ведущий проекта.',
    });
    stand.expectNothingWritten();
  });

  it('адрес не разобрать — PROJECT_REPO_ADDRESS_INVALID', async () => {
    stand.seed();
    const said = 'https://vera:secret@github.com/recode-ak/polis';
    const res = await connect(VERA, { repo: said });
    expectErr(res, 'PROJECT_REPO_ADDRESS_INVALID');
    stand.expectNothingWritten();
  });

  it('занят открытым проектом другой компании — PROJECT_REPO_TAKEN', async () => {
    stand.seed();
    const elsewhere = { polisId: testUuid('other'), name: 'Касса' };
    const holder = stand.seedOther(elsewhere, (p) =>
      p.connectRepo(repo(), OLEG, T0),
    );
    const { payload } = expectErr(await connect(), 'PROJECT_REPO_TAKEN');
    expect(payload).toEqual({
      repo: REPO,
      projectId: holder.uuid,
      name: 'Касса',
    });
    stand.expectNothingWritten();
  });

  it('тот проект закрыт — репозиторий свободен', async () => {
    stand.seed();
    stand.seedOther(
      {},
      (p) => p.connectRepo(repo(), OLEG, T0),
      (p) => p.stop('так', LEADER, T0),
    );
    expectOk(await connect());
  });

  it('уже у этого проекта — PROJECT_NOTHING_CHANGED', async () => {
    stand.seed();
    stand.given((p) => p.connectRepo(repo(), VERA, T0));
    expectErr(await connect(), 'PROJECT_NOTHING_CHANGED');
    stand.expectNothingWritten();
  });

  it('постороннему — отказ права, каким бы ни был адрес', async () => {
    stand.seed();
    stand.seedOther({}, (p) => p.connectRepo(repo(), OLEG, T0));
    for (const said of [REPO, 'не адрес']) {
      expectErr(await connect(ALIEN, { repo: said }), 'ACCESS_DENIED');
    }
  });

  it('проект закрыт — PROJECT_CLOSED', async () => {
    stand.seed();
    stand.given((p) => p.stop('так', LEADER, T0));
    const { payload } = expectErr(await connect(), 'PROJECT_CLOSED');
    expect(payload).toEqual({ state: 'stopped' });
    stand.expectNothingWritten();
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    stand.seed();
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await connect(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await connect(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
