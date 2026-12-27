import { beforeEach, describe, expect, it } from 'bun:test';
import { ListPolisesUcDef } from '@polis/domain/polis/contract';
import { CoreErrors, GuestCaller } from 'dmg-core';
import { expectErr, expectOk, TEST_TRACE, testUuid } from 'dmg-core/testing';
import {
  ALIEN,
  POLIS,
  PROJECT,
  T0,
  T1,
  VERA,
} from '../../project/uc/project-uc.fixture';
import {
  AppTaskUcStand,
  DEV,
  KIND,
  NOWHERE,
  request,
  SCHOOL,
} from './app-task-uc.fixture';
import { ListAppTasksUc } from './list-app-tasks.uc';
import { OTHER_POLIS, TASK } from './task-uc.fixture';

const [OLDER, THIRD] = [testUuid('older-task'), testUuid('third-task')];
const OTHER_KIND = 'returnRequest';

let stand: AppTaskUcStand;
let uc: ListAppTasksUc;
beforeEach(() => {
  stand = new AppTaskUcStand();
  uc = new ListAppTasksUc(stand.deps, stand.module);
});

const ask = (input: { app: string; kind?: string } = { app: SCHOOL }) =>
  uc.handle(input, new GuestCaller(), TEST_TRACE);
const list = async (app = SCHOOL, kind?: string) =>
  expectOk(await ask({ app, kind }));
const ids = async (app = SCHOOL, kind?: string) =>
  (await list(app, kind)).map(({ taskId }) => taskId);

describe('ListAppTasksUc', () => {
  it('открытые по всем полисам, давно ждущие первыми, с людьми и app; полисы спросили раз', async () => {
    stand.seed();
    const goal = { projectId: PROJECT, name: 'Прежнее' };
    stand.seedApp({ goal, due: '2027-01-15' });
    const times = { since: T0 - 5, expiresAt: T1 };
    // Открыта позже, а ждёт дольше; человека из неё нет ни в одном полисе.
    const older = { uuid: OLDER, polisId: OTHER_POLIS, at: T1, key: 'group-2' };
    stand.seedApp({ ...older, ...times, personIds: [ALIEN] });

    const { key, refs, text } = request;
    const app = { name: SCHOOL, kind: KIND, refs };
    const [first, second] = await list();
    expect(first).toEqual({
      ...{ taskId: OLDER, text, state: 'open', since: T1, vacant: false },
      polis: { polisId: OTHER_POLIS, name: 'gis-expert' },
      app: { ...app, key: 'group-2', ...times },
      people: [{ person: { personId: ALIEN }, left: false }],
    });
    expect(second).toEqual({
      ...{ taskId: TASK, text, state: 'open', since: T0, vacant: false },
      polis: { polisId: POLIS, name: 'u7-dev' },
      ...{ goal: { ...goal, name: 'open-polis' }, due: '2027-01-15' },
      app: { ...app, key, since: T0 },
      people: [
        { person: { personId: VERA, name: 'Вера' }, left: false },
        {
          person: { personId: request.personIds[1], name: 'Олег' },
          left: false,
        },
      ],
    } as never);
    expect(await list()).toHaveLength(2);
    const names = stand.polis.received.map(({ def }) => def.name);
    expect(new Set(names)).toEqual(new Set([ListPolisesUcDef.name]));
  });

  it('назван вид — только он; незнакомые вид и приложение — пусто', async () => {
    stand.seedApp();
    stand.seedApp({ uuid: OLDER, kind: OTHER_KIND, at: T1 });
    stand.seedApp({ uuid: THIRD, app: DEV });
    expect(await ids()).toEqual([TASK, OLDER]);
    expect(await ids(SCHOOL, OTHER_KIND)).toEqual([OLDER]);
    expect(await ids(DEV, KIND)).toEqual([THIRD]);
    expect(await ids(DEV, OTHER_KIND)).toEqual([]);
    expect(await ids('u7-crm')).toEqual([]);
  });

  it('закрытых и поручений нет; полиса нет — нет одной её строки', async () => {
    stand.seedApp({}, (task) => task.close('done', T1));
    stand.seedTask({ uuid: OLDER });
    stand.seedApp({ uuid: testUuid('lost'), polisId: NOWHERE });
    stand.seedApp({ uuid: THIRD, key: 'group-3' });
    expect(await ids()).toEqual([THIRD]);
  });

  it('сосед не ответил — отказ; сервис людей молчит — без имён', async () => {
    stand.seedApp();
    stand.silence();
    const [task] = await list();
    expect(task?.people?.[0]).toEqual({
      ...{ person: { personId: VERA }, left: false },
    });
    stand.polis.answer(ListPolisesUcDef, () =>
      CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'polis' }),
    );
    expectErr(await ask(), 'SERVICE_UNAVAILABLE');
  });
});
