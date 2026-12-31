import {
  ActivitiesModuleDef,
  type CloseActivityUcDef,
  type EditActivityUcDef,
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
  ok,
  SystemCaller,
  Trace,
  UserCaller,
} from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import { StubFacade, testAppContext, testUuid } from 'dmg-core/testing';
import type { ActivitiesDeps } from './activities.module';
import { CloseActivityUc } from './activity/uc/close-activity.uc';
import { EditActivityUc } from './activity/uc/edit-activity.uc';
import { GetActivityUc } from './activity/uc/get-activity.uc';
import { InviteToActivityUc } from './activity/uc/invite-to-activity.uc';
import { ListActivitiesUc } from './activity/uc/list-activities.uc';
import { MarkActivityUc } from './activity/uc/mark-activity.uc';
import { OpenActivityUc } from './activity/uc/open-activity.uc';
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

  /** Сколько раз спрашивали соседей. */
  get asked(): number {
    return this.polis.received.length + this.projects.received.length;
  }

  /** Запись, как она лежит; нет — не заведено. */
  async stored() {
    return (await this.activityRepo.findById(ACTIVITY))?.snapshot();
  }
}
