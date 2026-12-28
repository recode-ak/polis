import { expect } from 'bun:test';
import { EventMemory } from '@polis/be-app';
import {
  ClosePolisUcDef,
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisModuleDef,
  SetPolisKindUcDef,
} from '@polis/domain/polis/contract';
import {
  type InsideGoal,
  ProjectAr,
  ProjectsModuleDef,
} from '@polis/domain/projects';
import { GetUsersByIdsUcDef, UserModuleDef } from '@polis/domain/user/contract';
import {
  CoreErrors,
  type DomainError,
  type OutputOf,
  ok,
  type Result,
  Trace,
  UserCaller,
} from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectOk,
  StubFacade,
  testAppContext,
  testUuid,
} from 'dmg-core/testing';
import type { ProjectsDeps } from '../../projects.module';
import { TaskRepoFake } from '../../task/task.repo.fake';
import { ProjectRepoFake } from '../project.repo.fake';

export const LEADER = testUuid('nurbolat');
/** Ведёт проект. */
export const VERA = testUuid('vera');
/** Член компании, проекта не ведёт. */
export const OLEG = testUuid('oleg');
/** Организатор компании, но не руководитель; проекта не ведёт. */
export const MARAT = testUuid('marat');
/** В компании не состоит. */
export const ALIEN = testUuid('stranger');
/** В членах не состоит: участница полиса, которую называют принимающей. */
export const GULNARA = testUuid('gulnara');
export const POLIS = testUuid('polis');
export const PROJECT = testUuid('project');
/** Полис-проект внутри компании: команда, которая сама ведёт своё дело. */
export const TEAM = testUuid('team');
/** Верхняя цель, внутри которой стоят вложенные. */
export const OUTER = testUuid('outer');
/** Вложенные в неё, по одной на каждый ход. */
export const GOALS = {
  next: testUuid('goal-next'),
  started: testUuid('goal-started'),
  submitted: testUuid('goal-submitted'),
};
export const T0 = Date.UTC(2026, 11, 23);
export const T1 = Date.UTC(2027, 1, 1);

const NAMES: Readonly<Record<string, string>> = {
  [LEADER]: 'Нурболат',
  [VERA]: 'Вера',
  [OLEG]: 'Олег',
  [GULNARA]: 'Гульнара',
};

/** Ответ полю текста, где пусто. */
export const noText = (path: string) => ({
  path,
  message: 'Нужен текст: пустое не подходит',
});

/** Ответ полю в одну строку, где строк две. */
export const oneLine = (path: string) => ({
  path,
  message: 'Текст в одну строку, без табуляции и служебных знаков',
});

export const as = (uuid: string) => new UserCaller({ uuid });

/** След действия из приложения; имя не названо — безымянное. */
export const fromApp = (name?: string) =>
  Trace.fromRequest({
    requestId: crypto.randomUUID(),
    ...(name !== undefined && { channel: { name } }),
  });

type Inside = OutputOf<typeof GetPolisUcDef>['inside'][number];

/** Ответ «Полиса» о полисе: кто в нём член и кто из них организатор. */
export const polisAnswer = (
  polis: {
    readonly polisId: string;
    readonly name: string;
    readonly ownerApp?: string | undefined;
    readonly closed?: OutputOf<typeof GetPolisUcDef>['closed'];
  },
  members: readonly string[],
  organizers: readonly string[],
  inside: readonly Inside[] = [],
) =>
  ok({
    ...polis,
    kind: 'company',
    inside: [...inside],
    since: T0,
    leader: { personId: LEADER },
    members: members.map((personId) => ({
      person: { personId },
      since: T0,
      voice: false,
      ...(organizers.includes(personId) && { organizerSince: T0 }),
    })),
  });

/** Состояния стадии 1, до которых стенд доводит проект. */
type Reached = 'next' | 'started' | 'submitted' | 'accepted';

/** Шаг, который был до проверяемого; отказ — ошибка стенда. */
type Act = (project: ProjectAr) => Result<unknown, DomainError>;

const isRecord = (payload: unknown) => 'no' in (payload as object);

/** Стенд операций модуля: компания Нурболата, в ней Вера, Олег и Марат. */
export class ProjectUcStand {
  readonly module = ProjectsModuleDef;
  readonly repo = new ProjectRepoFake();
  readonly tasks = new TaskRepoFake();
  /** Прошлое проектов: его читает только исправление слов. */
  readonly events = new EventMemory();
  readonly polis = new StubFacade(PolisModuleDef);
  readonly users = new StubFacade(UserModuleDef);
  /** Приложения-хозяева: полис → имя; полиса здесь нет — хозяин не назван. */
  owners: Readonly<Record<string, string>> = {};
  readonly ctx = testAppContext({ at: T1 });
  /** Сколько событий было, когда о вестях спросили в прошлый раз. */
  private asked = 0;
  readonly deps: ProjectsDeps = {
    app: this.ctx.app,
    facades: new ModuleFacades([this.polis, this.users]),
    projectRepo: this.repo,
    taskRepo: this.tasks,
    records: this.events,
  };

  constructor() {
    this.members(LEADER, VERA, OLEG, MARAT);
    this.users.answer(GetUsersByIdsUcDef, ({ userIds }) => {
      const users = userIds.flatMap((uuid, at) => {
        const name = NAMES[uuid];
        const rest = { telegramId: 1001 + at, nick: 'nick', createdAt: 0 };
        return name === undefined ? [] : [{ uuid, name, ...rest }];
      });
      return ok({ users, unavailable: [] });
    });
  }

  /** Сервис людей молчит, а в копии никого. */
  silence(): void {
    this.users.answer(GetUsersByIdsUcDef, () =>
      CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'user' }),
    );
  }

  /** Кто сейчас в компании; организаторы — Нурболат, он руководит, и Марат. */
  members(...ids: string[]): void {
    const polis = { polisId: POLIS, name: 'u7-dev' };
    this.polis.answer(GetPolisUcDef, () =>
      polisAnswer(this.owned(polis), ids, [LEADER, MARAT]),
    );
  }

  /**
   * Нынешние участники полисов; о неназванном полисе — никого. Пока не сказано,
   * вопрос об участниках — ошибка: без принимающего его не задают.
   */
  participants(of: Readonly<Record<string, readonly string[]>>): void {
    const came = { at: T0, how: 'added' };
    this.polis.answer(GetParticipantsUcDef, ({ polisId }) =>
      ok({
        participants: (of[polisId] ?? []).map((personId) => ({
          person: { personId },
          periods: [{ periodId: testUuid(personId), came }],
        })),
      }),
    );
  }

  /**
   * Внутри компании стоит полис-проект: ведёт его Вера, второй организатор —
   * посторонний для компании, Олег — просто член. `own` — что ещё о ней скажет
   * «Полис», если не это.
   */
  team(
    leaderId = VERA,
    kind = 'project',
    parentId = POLIS,
    own: {
      readonly organizers?: readonly string[];
      readonly inside?: readonly Inside[];
      readonly closed?: OutputOf<typeof GetPolisUcDef>['closed'];
    } = {},
  ): void {
    // Закрывается без переходов; кто перешёл — отвечает тест закрытия.
    this.polis.answer(ClosePolisUcDef, () => ok({ moved: [] }));
    this.polis.answer(SetPolisKindUcDef, () => ok({ changed: true }));
    const head = { polisId: TEAM, name: 'Команда' };
    const leader = { personId: leaderId, name: 'Ведущая' };
    const { organizers = [VERA, ALIEN] } = own;
    const people = [...organizers, OLEG];
    const { members } = polisAnswer(head, people, organizers).value;
    // Соседняя команда — первой: своего ищут по id, а не берут, что попалось.
    const next = { polisId: testUuid('next-team'), name: 'Соседи' };
    const inside = [
      {
        ...next,
        kind: 'project',
        parentId: POLIS,
        leader: { personId: MARAT },
        members: polisAnswer(next, [MARAT], [MARAT]).value.members,
      },
      { ...this.owned(head), kind, parentId, leader, members },
    ];
    this.polis.answer(GetPolisUcDef, (input) => {
      const polisId = 'polisId' in input ? input.polisId : undefined;
      if (polisId === TEAM) {
        const { inside, closed } = own;
        const answer = polisAnswer(
          this.owned(head),
          people,
          organizers,
          inside,
        );
        const parent = { polisId: parentId, name: 'u7-dev' };
        return ok({ ...answer.value, kind, parent, closed });
      }
      const company = { polisId: POLIS, name: 'u7-dev' };
      const all = [LEADER, VERA, OLEG, MARAT];
      return polisAnswer(this.owned(company), all, [LEADER, MARAT], inside);
    });
  }

  protected owned<P extends { readonly polisId: string }>(polis: P) {
    return { ...polis, ownerApp: this.owners[polis.polisId] };
  }

  /** Проект Веры с одной стадией в названном состоянии — записан раньше. */
  seed(
    state: Reached = 'next',
    extra: { customer?: string; ownPolisId?: string; current?: true } = {},
    basis: 'customer' | 'own' = 'own',
  ): ProjectAr {
    const input = {
      uuid: PROJECT,
      polisId: POLIS,
      name: 'open-polis',
      result: 'Любая компания живёт полисом',
      managerId: VERA,
      ...extra,
    };
    const project = expectOk(ProjectAr.create(input, LEADER, T0));
    const stage = { name: 'Замысел', result: 'Текст', check: 'Прочесть' };
    expectOk(project.addStage(stage, VERA, T0));
    if (state !== 'next') expectOk(project.startStage(1, VERA, T0));
    if (state === 'submitted' || state === 'accepted') {
      const done = { stage: 1, ready: 'Текст готов', where: 'docs/concept.md' };
      expectOk(project.submitStage(done, VERA, T0));
    }
    if (state === 'accepted') {
      const accepted = { stage: 1, words: 'да', basis };
      expectOk(project.acceptStage(accepted, LEADER, T0));
    }
    this.repo.seed(project.snapshot());
    return project;
  }

  /**
   * Верхняя цель Веры и три вложенные: впереди, в работе и сданная. Ведёт их
   * `managerId`, не назван — Олег; `acceptorId` — принимающий верхней.
   */
  seedGoals(
    extra: {
      readonly customer?: string;
      readonly acceptorId?: string;
      readonly managerId?: string;
    } = {},
  ): void {
    const { acceptorId, customer, managerId = OLEG } = extra;
    const name = 'Портал';
    this.seedOther({ uuid: OUTER, name, managerId: VERA, customer }, (outer) =>
      acceptorId
        ? outer.assignAcceptor({ acceptorId, reason: 'так' }, LEADER, T0)
        : ok(),
    );
    const start = (goal: ProjectAr) => goal.startGoal(OLEG, T0);
    const sent = { ready: 'Макет', where: 'figma' };
    const submit = (goal: ProjectAr) => goal.submitGoal(sent, OLEG, T0);
    const goal = { projectId: OUTER, name };
    this.seedOther({
      ...{ uuid: GOALS.next, name: 'Меню', managerId },
      inside: { goal, order: 1 },
    });
    this.seedOther(
      {
        uuid: GOALS.started,
        name: 'Каталог',
        managerId,
        inside: { goal, order: 2 },
      },
      start,
    );
    this.seedOther(
      {
        uuid: GOALS.submitted,
        name: 'Поиск',
        managerId,
        inside: { goal, order: 3 },
      },
      ...[start, submit],
    );
  }

  /** Меняет записанную цель так, будто это было раньше. */
  givenGoal(uuid: string, ...acts: readonly Act[]): void {
    const goal = this.repo.restoredOrThrow(uuid);
    for (const act of acts) expectOk(act(goal));
    this.repo.seed(goal.snapshot());
  }

  /** Другой проект; `acts` — что с ним успели сделать. */
  seedOther(
    input: {
      uuid?: string;
      polisId?: string;
      ownPolisId?: string;
      name?: string;
      current?: true;
      managerId?: string;
      customer?: string | undefined;
      inside?: InsideGoal;
      at?: number;
    } = {},
    ...acts: readonly Act[]
  ): ProjectAr {
    const { at = T0, ...said } = input;
    const other = {
      uuid: testUuid('other-project'),
      polisId: POLIS,
      name: 'open-school',
      result: 'Школа работает',
      managerId: OLEG,
      ...said,
    };
    const project = expectOk(ProjectAr.create(other, LEADER, at));
    for (const act of acts) expectOk(act(project));
    this.repo.seed(project.snapshot());
    return project;
  }

  /** По этому id уже есть запись истории, а проекта с ним нет. */
  async recordOf(aggregateId: string): Promise<void> {
    const basis = 'делаем приложения';
    const payload = { no: 1, at: T0, by: LEADER, personId: LEADER, basis };
    const name = 'polis.polis.registered';
    const eventId = crypto.randomUUID();
    await this.events.put([{ eventId, aggregateId, name, payload }]);
  }

  /** Меняет записанный проект так, будто это было раньше. */
  given(...acts: readonly Act[]): void {
    const project = this.repo.restoredOrThrow(PROJECT);
    for (const act of acts) expectOk(act(project));
    this.repo.seed(project.snapshot());
  }

  /** Записи истории: у них есть номер, у вестей приложению — нет. */
  private get records() {
    return this.ctx.published.filter(({ payload }) => isRecord(payload));
  }

  /** Что записали действия: вид записи и её содержание, по порядку. */
  recorded() {
    return this.records.map(({ name, payload }) => ({
      kind: name.replace('projects.project.', ''),
      ...(payload as { readonly by?: string }),
    }));
  }

  /** События-записи, без вестей приложениям: о вестях — `told()`. */
  get past() {
    return this.ctx.published.filter(({ payload }) => isRecord(payload));
  }

  /** Вести приложениям с прошлого вопроса: какая и что в ней. */
  told(): readonly object[] {
    const notices = this.ctx.published.slice(this.asked);
    this.asked = this.ctx.published.length;
    return notices
      .filter(({ payload }) => !isRecord(payload))
      .map(({ name, payload }) => ({
        kind: name.split('.').at(-1),
        ...(payload as object),
      }));
  }

  /** Отказ ничего не оставил: ни записи проекта, ни события. */
  expectNothingWritten(): void {
    expect(this.repo.saved).toEqual([]);
    expect(this.ctx.published).toEqual([]);
  }
}
