import { beforeEach, describe, expect, it } from 'bun:test';
import { GetPolisUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { CoreErrors } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import { AddStageUc } from './add-stage.uc';
import {
  as,
  LEADER,
  noText,
  OLEG,
  OUTER,
  oneLine,
  POLIS,
  PROJECT,
  ProjectUcStand,
  T1,
  VERA,
} from './project-uc.fixture';

let stand: ProjectUcStand;
let uc: AddStageUc;
beforeEach(() => {
  stand = new ProjectUcStand();
  uc = new AddStageUc(stand.deps, stand.module);
});

const VALID = {
  projectId: PROJECT,
  name: 'Проба',
  result: 'Запись работает\nи отменяется',
  check: 'Записаться самому\nи отменить',
  due: '2027-03-01',
  before: 1,
};

const add = (by = VERA, input: object = {}) =>
  uc.handle({ ...VALID, ...input }, as(by), TEST_TRACE);

const issuesOf = async (input: object) =>
  expectErr(await add(VERA, input), 'INPUT_VALIDATION').payload.issues;

describe('AddStageUc', () => {
  it('руководитель проекта добавил — номер в ответе, автор и день от системы, место названо', async () => {
    stand.seed();

    expect(expectOk(await add())).toEqual({ stage: 2 });

    const project = stand.repo.restoredOrThrow(PROJECT);
    expect(project.details().stages.map(({ stage }) => stage)).toEqual([2, 1]);
    const { projectId, ...said } = VALID;
    expect(stand.recorded().at(-1)).toMatchObject({
      kind: 'stageAdded',
      at: T1,
      by: VERA,
      ...said,
    });
    expect(stand.polis.received.map(({ input }) => input)).toEqual([
      { polisId: POLIS },
    ]);
  });

  it('пустые тексты; дня нет — отказ', async () => {
    stand.seed();
    for (const field of ['name', 'result', 'check']) {
      expect(await issuesOf({ [field]: ' ' })).toEqual([noText(field)]);
    }
    expect(await issuesOf({ name: 'раз\nдва' })).toEqual([oneLine('name')]);
    expect(await issuesOf({ due: '' })).toEqual([
      { path: 'due', message: 'Поле не заполнено' },
    ]);
    stand.expectNothingWritten();
  });

  it('нет проекта — PROJECT_NOT_FOUND, «Полис» не спрошен', async () => {
    const projectId = testUuid('missing');
    const res = await add(VERA, { projectId });
    expect(expectErr(res, 'PROJECT_NOT_FOUND').payload).toEqual({ projectId });
    expect(stand.polis.received).toEqual([]);
  });

  it('руководитель проекта вышел из компании — отказ права; руководитель компании может', async () => {
    stand.seed();
    stand.members(LEADER, OLEG);
    expectErr(await add(VERA), 'ACCESS_DENIED');
    stand.expectNothingWritten();
    expectOk(await add(LEADER));
  });

  it('нет стадии, перед которой ставят, — PROJECT_STAGE_NOT_FOUND', async () => {
    stand.seed();
    const res = await add(VERA, { before: 7 });
    expectErr(res, 'PROJECT_STAGE_NOT_FOUND');
    stand.expectNothingWritten();
  });

  it('внутри вложенные цели — PROJECT_PLAN_BUSY, сколько их', async () => {
    stand.seedGoals();
    const res = await add(VERA, { projectId: OUTER, before: undefined });
    const { payload } = expectErr(res, 'PROJECT_PLAN_BUSY');
    expect(payload).toEqual({ stages: 0, goals: 3 });
    stand.expectNothingWritten();
  });

  it('компании нет или «Полис» не ответил — его отказ как есть', async () => {
    stand.seed();
    stand.polis.answer(GetPolisUcDef, () =>
      PolisErrors.NOT_FOUND.err({ polisId: POLIS }),
    );
    expectErr(await add(), 'POLIS_NOT_FOUND');
    stand.polis.answer(GetPolisUcDef, () => CoreErrors.SERVER_INTERNAL.err());
    expectErr(await add(), 'SERVER_INTERNAL');
    stand.expectNothingWritten();
  });
});
