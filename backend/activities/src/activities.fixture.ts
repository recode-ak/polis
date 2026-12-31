import {
  ActivitiesModuleDef,
  type CloseActivityUcDef,
  type CountActivitiesUcDef,
  type EditActivityUcDef,
  type GetActivityUcDef,
  type InviteToActivityUcDef,
  type ListActivitiesUcDef,
  type MarkActivityUcDef,
  type OpenActivityUcDef,
} from '@polis/domain/activities/contract';
import {
  GetPolisUcDef,
  PolisErrors,
  PolisModuleDef,
} from '@polis/domain/polis/contract';
import {
  GetProjectUcDef,
  GetTaskUcDef,
  ProjectErrors,
  ProjectsModuleDef,
  TaskErrors,
} from '@polis/domain/projects/contract';
import {
  type Caller,
  CoreErrors,
  GuestCaller,
  type Identified,
  type InputOf,
  type OutputOf,
  ok,
  SystemCaller,
  Trace,
  UserCaller,
} from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import { StubFacade, testAppContext, testUuid } from 'dmg-core/testing';
import type { ActivitiesDeps } from './activities.module';
import { CloseActivityUc } from './activity/uc/close-activity.uc';
import { CountActivitiesUc } from './activity/uc/count-activities.uc';
import { EditActivityUc } from './activity/uc/edit-activity.uc';
import { GetActivityUc } from './activity/uc/get-activity.uc';
import { InviteToActivityUc } from './activity/uc/invite-to-activity.uc';
import { ListActivitiesUc } from './activity/uc/list-activities.uc';
import { MarkActivityUc } from './activity/uc/mark-activity.uc';
import { OpenActivityUc } from './activity/uc/open-activity.uc';
import { SayAbsentUc } from './activity/uc/say-absent.uc';
import { activitiesStore } from './infra/activities.store';
import { ActivitySqliteRepo } from './infra/activity.sqlite-repo';

export const SCHOOL = 'open-school';
export const ACTIVITY = testUuid('activity');
/** Полис, где стоят цель и задача. */
export const GROUP = testUuid('group');
/** Свой полис проекта. */
export const OWN = testUuid('own');
export const GOAL = testUuid('goal');
export const PROJECT = testUuid('project');
export const TASK = testUuid('task');
export const AUTHOR = testUuid('author');
export const VERA = testUuid('vera');
export const MARK = testUuid('mark');
/** Его не звали. */
export const ALIEN = testUuid('alien');
export const T0 = Date.UTC(2027, 0, 11, 9);
export const T1 = T0 + 60_000;
export const T2 = T1 + 60_000;

export const PEER = { code: 'peer', label: 'прошёл шаг' };
export const MENTOR = { code: 'mentor', label: 'ментор' };
export const FINE = { code: 'fine', label: 'Одобрено' };
export const FIX = { code: 'fix', label: 'Есть замечания' };

export const GUEST = new GuestCaller();
export const as = (uuid: string) => new UserCaller<Identified>({ uuid });
const from = { module: 'reviews', kind: 'job', name: 'sync' } as const;
/** Приложение само: человека за вызовом нет. */
export const ALONE = new SystemCaller<Identified>(from);
/** Приложение, когда его операцию позвал человек. */
export const behind = (uuid: string) =>
  new SystemCaller<Identified>(from, as(uuid));

/** След запроса из приложения; `null` — без подписи. */
const fromApp = (name: string | null) =>
  Trace.fromRequest({
    requestId: crypto.randomUUID(),
    ...(name !== null && { channel: { name } }),
  });

export type OpenInput = InputOf<typeof OpenActivityUcDef>;
export type MarkInput = InputOf<typeof MarkActivityUcDef>;
type InviteInput = InputOf<typeof InviteToActivityUcDef>;
type CloseInput = InputOf<typeof CloseActivityUcDef>;
export type ListInput = InputOf<typeof ListActivitiesUcDef>;
export type CountInput = InputOf<typeof CountActivitiesUcDef>;
type Counted = OutputOf<typeof CountActivitiesUcDef>['items'][number];
type Activity = OutputOf<typeof GetActivityUcDef>;
type EditInput = InputOf<typeof EditActivityUcDef>;

export const openInput: OpenInput = {
  ...{ activityId: ACTIVITY, about: { kind: 'project', id: GOAL } },
  ...{ kind: 'review', title: 'Посмотри форму заказа' },
  ...{ text: 'Смотри проверку полей', link: 'https://github.com/a/b/pull/1' },
  ...{ dueAt: T0 + 3 * 86_400_000, refs: { step: '7' } },
  people: [
    { personId: VERA, as: PEER },
    { personId: MARK, as: MENTOR },
  ],
};
export const taken: MarkInput = {
  ...{ activityId: ACTIVITY, personId: VERA, state: 'taken' },
};

const DEF = ActivitiesModuleDef;

/** Дела и полисы — заглушки; база мероприятий — настоящая, в памяти. */
export class ActivitiesStand {
  readonly polis = new StubFacade(PolisModuleDef);
  readonly projects = new StubFacade(ProjectsModuleDef);
  readonly ctx = testAppContext({ at: T0 });
  readonly store = activitiesStore({
    path: ':memory:',
    clock: this.ctx.app.clock,
  });
  readonly activityRepo = new ActivitySqliteRepo(this.store);
  readonly deps: ActivitiesDeps = {
    app: this.ctx.app,
    facades: new ModuleFacades([this.polis, this.projects]),
    activityRepo: this.activityRepo,
  };
  /** Кто ведёт полис; нет в списке — хозяин не назван. */
  readonly owners = new Map([
    [GROUP, SCHOOL],
    [OWN, SCHOOL],
  ]);
  readonly closedPolises = new Set<string>();
  /** Соседи не отвечают: сломан сервис. */
  broken = false;

  constructor() {
    this.projects.answer(GetProjectUcDef, ({ projectId }) => {
      if (this.broken) return CoreErrors.SERVER_INTERNAL.err();
      if (projectId !== GOAL && projectId !== PROJECT) {
        return ProjectErrors.NOT_FOUND.err({ projectId });
      }
      return ok({
        ...{ projectId, polis: { polisId: GROUP, name: 'Группа' } },
        ...(projectId === PROJECT && { ownPolisId: OWN }),
      }) as never;
    });
    this.projects.answer(GetTaskUcDef, ({ taskId }) => {
      if (this.broken) return CoreErrors.SERVER_INTERNAL.err();
      return taskId === TASK
        ? (ok({ taskId, polis: { polisId: GROUP, name: 'Группа' } }) as never)
        : TaskErrors.NOT_FOUND.err({ taskId });
    });
    this.polis.answer(GetPolisUcDef, (input) => {
      if (this.broken) return CoreErrors.SERVER_INTERNAL.err();
      const polisId = 'polisId' in input ? input.polisId : '';
      if (polisId !== GROUP && polisId !== OWN) {
        return PolisErrors.NOT_FOUND.err({ polisId });
      }
      return ok({
        ...{ polisId, name: 'Группа', ownerApp: this.owners.get(polisId) },
        ...(this.closedPolises.has(polisId) && {
          closed: { at: T0, basis: 'Окончен' },
        }),
      }) as never;
    });
  }

  open(
    input: OpenInput = openInput,
    caller: Caller<Identified> = behind(AUTHOR),
    app: string | null = SCHOOL,
  ) {
    const uc = new OpenActivityUc(this.deps, DEF);
    return uc.handle(input, caller, fromApp(app));
  }

  invite(
    people: InviteInput['people'],
    caller: Caller<Identified> = ALONE,
    app: string | null = SCHOOL,
    more: object = {},
  ) {
    const uc = new InviteToActivityUc(this.deps, DEF);
    const input = { activityId: ACTIVITY, people, ...more };
    return uc.handle(input, caller, fromApp(app));
  }

  edit(
    said: Partial<EditInput>,
    caller: Caller<Identified> = ALONE,
    app: string | null = SCHOOL,
  ) {
    const uc = new EditActivityUc(this.deps, DEF);
    const input = { activityId: ACTIVITY, ...said };
    return uc.handle(input, caller, fromApp(app));
  }

  mark(
    input: MarkInput = taken,
    caller: Caller<Identified> = ALONE,
    app: string | null = SCHOOL,
  ) {
    const uc = new MarkActivityUc(this.deps, DEF);
    return uc.handle(input, caller, fromApp(app));
  }

  close(
    said: Partial<CloseInput> = {},
    caller: Caller<Identified> = ALONE,
    app: string | null = SCHOOL,
  ) {
    const uc = new CloseActivityUc(this.deps, DEF);
    const input = { activityId: ACTIVITY, outcome: 'done' as const, ...said };
    return uc.handle(input, caller, fromApp(app));
  }

  get(caller: Caller<Identified> = GUEST, activityId = ACTIVITY) {
    const uc = new GetActivityUc(this.deps, DEF);
    return uc.handle({ activityId }, caller, fromApp(null));
  }

  list(input: ListInput = {}, caller: Caller<Identified> = GUEST) {
    const uc = new ListActivitiesUc(this.deps, DEF);
    return uc.handle(input, caller, fromApp(null));
  }

  count(input: CountInput, caller: Caller<Identified> = GUEST) {
    const uc = new CountActivitiesUc(this.deps, DEF);
    return uc.handle(input, caller, fromApp(null));
  }

  sayAbsent(
    caller: Caller<Identified> = as(VERA),
    app: string | null = SCHOOL,
    said: object = {},
  ) {
    const uc = new SayAbsentUc(this.deps, DEF);
    return uc.handle({ activityId: ACTIVITY, ...said }, caller, fromApp(app));
  }

  /** Сколько раз спрашивали соседей. */
  get asked(): number {
    return this.polis.received.length + this.projects.received.length;
  }

  /** Запись, как она лежит; нет — не заведено. */
  async stored() {
    return (await this.activityRepo.findById(ACTIVITY))?.snapshot();
  }
}

/** Тот же счёт перебором мероприятий, от новых к старым: с ним сверяют запрос. */
export function countedByHand(
  newest: readonly Activity[],
  { personIds, polisIds, kinds, open, openedAfter }: CountInput,
): Counted[] {
  const lines = new Map<string, Counted>();
  const fits = newest.filter(
    ({ polisId, kind, closed, openedAt }) =>
      closed?.outcome !== 'cancelled' &&
      (polisIds?.includes(polisId) ?? true) &&
      (kinds?.includes(kind) ?? true) &&
      (open === undefined || open === !closed) &&
      (openedAfter === undefined || openedAt > openedAfter),
  );
  for (const { kind, people } of fits) {
    for (const { personId, as: role, invitedAt, state, marks } of people) {
      if (!personIds.includes(personId) || state === 'absent') continue;
      const did = (what: string) => marks.some((each) => each.state === what);
      const isDone = did('done');
      if (invitedAt === undefined && !isDone) continue;
      const key = JSON.stringify([personId, kind, role.code]);
      const zero = { invited: 0, taken: 0, done: 0, uninvited: 0 };
      const line = lines.get(key) ?? { personId, kind, as: role, ...zero };
      lines.set(key, line);
      if (invitedAt === undefined) {
        line.uninvited++;
        continue;
      }
      line.invited++;
      if (isDone || did('taken')) line.taken++;
      if (isDone) line.done++;
    }
  }
  const order = [...lines.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  return order.map(([, line]) => line);
}
