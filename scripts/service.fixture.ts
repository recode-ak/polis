import {
  type Caller,
  type Identified,
  SystemCaller,
  Trace,
  UserCaller,
} from 'dmg-core';
import {
  AwaitingBus,
  expectOk,
  MemoryLogger,
  testUuid,
} from 'dmg-core/testing';
import { person } from 'open-users/connect';
import { App } from '../runners/assembly/src/app';

export const VERA = testUuid('vera');
export const vera = new UserCaller<Identified>({ uuid: VERA });
/** Приложение, которое ведёт полис. */
export const SCHOOL = 'open-school';
export const school = new SystemCaller<Identified>({
  ...{ module: 'groups', kind: 'job', name: 'sync' },
});

/** Сервис над этим каталогом данных: операция — по адресу, с подписью школы. */
export function serviceAt(dataDir: string) {
  const users = {
    people: [person({ uuid: VERA, name: 'Вера', telegramId: 1 })],
  };
  const app = new App(
    { mode: 'test', dataDir, users, feedUrl: 'http://127.0.0.1:1' },
    { bus: new AwaitingBus(), logger: new MemoryLogger() },
  );
  return async (path: string, input: object, by: Caller<Identified>) => {
    const [module = '', uc = ''] = path.split('.');
    const channel = { name: SCHOOL };
    const trace = Trace.fromRequest({ requestId: path, channel });
    return expectOk(await app.dispatchByName(module, { uc, input }, by, trace));
  };
}

type Act = ReturnType<typeof serviceAt>;

/** Полис школы; его id. */
export async function foundedSchool(act: Act): Promise<string> {
  const own = { name: 'Школа', leaderId: VERA, basis: 'так решили' };
  const said = { ...own, ownerApp: SCHOOL };
  const made = await act('polis.registerPolis', said, vera);
  return (made as { polisId: string }).polisId;
}

export const ACTIVITY = testUuid('activity');

/** Мероприятие Веры у цели школы: завели и поправили. */
export async function openedReview(act: Act): Promise<void> {
  const polisId = await foundedSchool(act);
  const projectId = testUuid('goal');
  const goal = { projectId, polisId, name: 'Магазин', result: 'Работает' };
  await act('projects.createProject', { ...goal, managerId: VERA }, school);
  const peer = { code: 'peer', label: 'прошёл шаг' };
  const review = {
    ...{ activityId: ACTIVITY, about: { kind: 'project', id: projectId } },
    ...{ kind: 'review', title: 'Код' },
    people: [{ personId: VERA, as: peer }],
  };
  await act('activities.openActivity', review, school);
  const said = { activityId: ACTIVITY, title: 'Посмотри код' };
  await act('activities.editActivity', said, school);
}
