import { AGENT, type Happened, isLedFrom } from '@polis/kernel';
import { DomainRuleDef, ok, type ReadonlyAr, RulesDef } from 'dmg-core';
import { PolisErrors } from '../../polis/contract';
import type { TaskAr } from '../task/task.ar';
import type { Acceptors } from './company';
import type { GoalTree } from './goal-tree';
import type { ProjectAr } from './project.ar';
import { ProjectErrors } from './project.errors';
import type { CompanyCtx } from './project.policy';

/** Id, который дало приложение, и что по нему уже есть. */
export type ProjectIdCtx = {
  /** Нет — id даст сервер. */
  readonly projectId: string | undefined;
  readonly same: ReadonlyAr<ProjectAr> | undefined;
  /** По id уже есть история: он может быть и у полиса, и у задачи. */
  readonly recorded: boolean;
};

const idFree = DomainRuleDef.define({
  name: 'idFree',
  label: 'Id свободен',
  description:
    'С названным id ещё нет ни проекта, ни полиса, ни задачи: история ищет по одному id.',
  error: ProjectErrors.ID_TAKEN,
  check: ({ projectId, same, recorded }: ProjectIdCtx) =>
    projectId !== undefined && (same || recorded)
      ? ProjectErrors.ID_TAKEN.err({ projectId })
      : ok(),
});

/** Полис, который называют своим для проекта; нет — заводят цель. */
type OwnPolis = { readonly ownPolisId?: string };

/** Где стоит дело и кто стоит внутри, на любой глубине. */
export type OwnPolisCtx = OwnPolis & {
  readonly polisId: string;
  readonly inside: readonly {
    readonly polisId: string;
    readonly parentId: string;
    readonly kind: string;
  }[];
};

const ownPolisHere = DomainRuleDef.define({
  name: 'ownPolisHere',
  label: 'Свой полис стоит там же, где проект',
  description: 'Он стоит прямо внутри полиса, где стоит дело.',
  error: ProjectErrors.OWN_POLIS_WRONG_PLACE,
  check: ({ polisId, ownPolisId, inside }: OwnPolisCtx) =>
    ownPolisId === undefined ||
    inside.some((own) => own.polisId === ownPolisId && own.parentId === polisId)
      ? ok()
      : ProjectErrors.OWN_POLIS_WRONG_PLACE.err({ ownPolisId }),
});

const ownPolisIsProject = DomainRuleDef.define({
  name: 'ownPolisIsProject',
  label: 'Свой полис — полис-проект',
  description: 'Подразделение и компания своим полисом проекта не бывают.',
  error: ProjectErrors.OWN_POLIS_WRONG_KIND,
  check: ({ ownPolisId, inside }: OwnPolisCtx) => {
    const own = inside.find(({ polisId }) => polisId === ownPolisId);
    return own && own.kind !== 'project'
      ? ProjectErrors.OWN_POLIS_WRONG_KIND.err({ ownPolisId: own.polisId })
      : ok();
  },
});

const ownPolisFree = DomainRuleDef.define({
  name: 'ownPolisFree',
  label: 'У своего полиса ещё нет проекта',
  description:
    'Один полис — один проект, и закрытый проект полис занимает; не занимает закрытый тем, что полис сменил вид.',
  error: ProjectErrors.OWN_POLIS_BUSY,
  check: ({
    ownPolisId,
    others,
  }: OwnPolis & Pick<ProjectNameCtx, 'others'>) => {
    const busy = others.find(
      (project) =>
        project.ownPolisId === ownPolisId && !project.isPastOf(ownPolisId),
    );
    return ownPolisId !== undefined && busy
      ? ProjectErrors.OWN_POLIS_BUSY.err({ projectId: busy.uuid })
      : ok();
  },
});

const noOwnPolis = DomainRuleDef.define({
  name: 'noOwnPolis',
  label: 'Это цель',
  description:
    'Руководителя меняют, другому полису передают, в «Текущие» и «Дела» перемещают и свой полис дают только цели: проектом со своим полисом руководит тот, кто ведёт этот полис, стоит он там же, где полис, а второй полис ему не нужен.',
  error: ProjectErrors.HAS_OWN_POLIS,
  check: ({ project }: { readonly project: ReadonlyAr<ProjectAr> }) =>
    project.ownPolisId
      ? ProjectErrors.HAS_OWN_POLIS.err({ ownPolisId: project.ownPolisId })
      : ok(),
});

/** Цель, над которой действие, и её соседи. */
type TreeCtx = {
  readonly project: ReadonlyAr<ProjectAr>;
  readonly tree: GoalTree;
};

const goalNested = DomainRuleDef.define({
  name: 'goalNested',
  label: 'Цель вложенная',
  description:
    'Начинают, сдают, принимают и возвращают только цель, что стоит внутри другой; верхнюю, и закрытую, — нет.',
  error: ProjectErrors.NOT_NESTED,
  check: ({ project }: Pick<TreeCtx, 'project'>) =>
    project.goalId === undefined ? ProjectErrors.NOT_NESTED.err() : ok(),
});

const goalTop = DomainRuleDef.define({
  name: 'goalTop',
  label: 'Цель верхняя',
  description:
    'Свой полис, место в «Текущих» и другой полис — только у верхней цели; у вложенной всё это берётся у неё.',
  error: ProjectErrors.INSIDE_GOAL,
  check: ({ project: { goalId } }: Pick<TreeCtx, 'project'>) =>
    goalId === undefined ? ok() : ProjectErrors.INSIDE_GOAL.err({ goalId }),
});

const onlyAccepted = DomainRuleDef.define({
  name: 'onlyAccepted',
  label: 'Вложенную люди принимают',
  description:
    'Выполненной вложенную закрывает приёмка; без приёмки — только приложение, которое ведёт полис. Закрытая ответит сама: повтор слышит её исход.',
  error: ProjectErrors.INSIDE_GOAL,
  check: ({
    project: { goalId, isOpen },
    byPerson,
  }: Pick<TreeCtx, 'project'> & { readonly byPerson: boolean }) =>
    goalId !== undefined && isOpen && byPerson
      ? ProjectErrors.INSIDE_GOAL.err({ goalId })
      : ok(),
});

const noGoalsInside = DomainRuleDef.define({
  name: 'noGoalsInside',
  label: 'Внутри целей не заводили',
  description:
    'Цель с вложенными, и закрытыми, другому полису не передают. Закрытая ответит сама.',
  error: ProjectErrors.HAS_GOALS,
  check: ({ project: { uuid, isOpen }, tree }: TreeCtx) => {
    const goals = tree.inside(uuid).length;
    return isOpen && goals > 0 ? ProjectErrors.HAS_GOALS.err({ goals }) : ok();
  },
});

const outerOpen = DomainRuleDef.define({
  name: 'outerOpen',
  label: 'Внешняя цель открыта',
  description: 'В закрытую цель новых не кладут.',
  error: ProjectErrors.CLOSED,
  check: ({ project }: Pick<TreeCtx, 'project'>) =>
    project.isOpen ? ok() : ProjectErrors.CLOSED.err(project.ending()),
});

const outerNotSubmitted = DomainRuleDef.define({
  name: 'outerNotSubmitted',
  label: 'Внешняя цель не ждёт приёмки',
  description:
    'В сданную вложенную цель ничего не кладут: приёмка встала бы на готовой работе. Сначала её возвращают.',
  error: ProjectErrors.GOAL_WRONG_STATE,
  check: ({ project }: Pick<TreeCtx, 'project'>) =>
    project.isSubmitted
      ? ProjectErrors.GOAL_WRONG_STATE.err({ step: 'submitted' })
      : ok(),
});

const neighbourHere = DomainRuleDef.define({
  name: 'neighbourHere',
  label: 'Соседняя стоит в той же цели',
  description:
    'Встать можно только перед вложенной той же внешней цели; перед закрытой — тоже.',
  error: ProjectErrors.NOT_FOUND,
  check: ({
    project,
    tree,
    before,
  }: TreeCtx & { readonly before?: string }) => {
    if (before === undefined) return ok();
    const isHere = tree.inside(project.uuid).some((one) => one.uuid === before);
    return isHere ? ok() : ProjectErrors.NOT_FOUND.err({ projectId: before });
  },
});

const polisOpen = DomainRuleDef.define({
  name: 'polisOpen',
  label: 'Полис открыт',
  description: 'В закрытый полис дел не заводят и не передают.',
  error: PolisErrors.CLOSED,
  check: ({ company }: CompanyCtx) =>
    company.isClosed ? PolisErrors.CLOSED.err() : ok(),
});

/** Дело, которое закрывают или отдают, и что стоит у него внутри. */
export type InsideCtx = {
  readonly project: ReadonlyAr<ProjectAr>;
  /** Полисы внутри, на любой глубине. */
  readonly inside: readonly {
    readonly polisId: string;
    readonly name: string;
    readonly parentId: string;
    readonly closed?: unknown;
  }[];
  /** Дела, что стоят в полисе проекта, и вложенные; у цели — вложенные в неё. */
  readonly within: readonly ReadonlyAr<ProjectAr>[];
  /** Вложенные закроются вместе с ней: держат её только задачи, и их тоже. */
  readonly stopsInner?: boolean;
  /** Задачи полиса, который управляет делом, и чужих целей тоже. */
  readonly tasks: readonly ReadonlyAr<TaskAr>[];
};

/**
 * Какие открытые дела держат это. Цель — прямые вложенные. Проект — верхние его
 * полиса и вложенные, чья внешняя закрыта: остальные закроются со своей внешней.
 */
function holding({ project, within, stopsInner = false }: InsideCtx) {
  const { uuid, ownPolisId } = project;
  const open = within.filter(({ isOpen }) => isOpen);
  if (ownPolisId === undefined) {
    return stopsInner ? [] : open.filter(({ goalId }) => goalId === uuid);
  }
  return open.filter(({ goalId }) => !open.some((one) => one.uuid === goalId));
}

const insideClosed = DomainRuleDef.define({
  name: 'insideClosed',
  label: 'Внутри дела всё закрыто',
  description:
    'У цели закрыты её задачи и вложенные цели; когда её останавливают, вложенные закроются с ней, а задачи закрыты на любой глубине. У проекта — дела, полисы и задачи прямо внутри своего полиса. Закрытое дело внутреннего уже не держит.',
  error: ProjectErrors.INSIDE_OPEN,
  check: (ctx: InsideCtx) => {
    const { project, inside, within, tasks, stopsInner } = ctx;
    const { uuid: projectId, ownPolisId, isOpen } = project;
    // Закрытому откажет оно само: полис его мог сменить вид и работать дальше.
    if (!isOpen) return ok();
    const isGoal = ownPolisId === undefined;
    const open = holding(ctx);
    const projects = open.map(({ uuid, name }) => ({ projectId: uuid, name }));
    // Полис с открытым делом закроется вместе с ним: дело уже названо.
    const polises = inside
      .filter(({ parentId, closed }) => parentId === ownPolisId && !closed)
      .filter(({ polisId }) => !open.some((one) => one.ownPolisId === polisId))
      .map(({ polisId, name }) => ({ polisId, name }));
    // Так и задача открытой цели: внутри неё, а цель или её внешняя уже названа.
    const goals = within.filter(({ isOpen }) => isOpen || isGoal);
    const isInside = (goalId: string | undefined) =>
      goals.some(({ uuid }) => uuid === goalId);
    const named = tasks
      .filter(({ isOpen }) => isOpen)
      .filter(({ goalId }) =>
        isGoal
          ? goalId === projectId || (stopsInner && isInside(goalId))
          : !isInside(goalId),
      )
      .map(({ uuid, text, app, doerIds }) => ({
        // Кого звать и куда, говорит сам отказ: спрашивать ещё раз не надо.
        taskId: uuid,
        text,
        personIds: [...doerIds],
        app,
      }));
    return projects.length + polises.length + named.length > 0
      ? ProjectErrors.INSIDE_OPEN.err({ projects, polises, tasks: named })
      : ok();
  },
});

/** Имя, которое хотят взять, и остальные проекты того же полиса. */
export type ProjectNameCtx = OwnPolis & {
  /** Нет — имя не меняют. */
  readonly name?: string;
  /** Внешняя того, кто берёт имя; нет — он верхний. Забыть её не даст тип. */
  readonly outerId: string | undefined;
  readonly others: readonly ReadonlyAr<ProjectAr>[];
};

const nameFree = DomainRuleDef.define({
  name: 'nameFree',
  label: 'Имя свободно в полисе',
  description:
    'Имени нет и не было ни у одного другого проекта этого полиса, и у закрытого; регистр и лишние пробелы не в счёт. Своё прежнее дело, закрытое сменой вида того же полиса, не в счёт. У проектов других полисов имя может быть таким же. Сверяют соседних: верхнего — с верхними, вложенную цель — с вложенными той же внешней.',
  error: ProjectErrors.NAME_TAKEN,
  check: ({ name, outerId, ownPolisId, others }: ProjectNameCtx) =>
    name !== undefined &&
    others
      .filter(({ goalId }) => goalId === outerId)
      .some(
        (project) => project.hasHeldName(name) && !project.isPastOf(ownPolisId),
      )
      ? ProjectErrors.NAME_TAKEN.err({ name })
      : ok(),
});

/** Кого ставят руководителем проекта и в каком полисе. */
export type ManagerCtx = CompanyCtx & {
  /** Нет — ведёт руководитель своего полиса проекта. */
  readonly managerId?: string;
};

const managerIsMember = DomainRuleDef.define({
  name: 'managerIsMember',
  label: 'Руководитель проекта — член полиса',
  description:
    'Вести цель может любой член полиса, с голосом или без; посторонний — нет.',
  error: ProjectErrors.MANAGER_NOT_MEMBER,
  check: ({ managerId, company }: ManagerCtx) =>
    managerId === undefined || company.hasMember(managerId)
      ? ok()
      : ProjectErrors.MANAGER_NOT_MEMBER.err({ managerId }),
});

/** Кого называют принимающим; `null` — снимают. */
export type AcceptorCtx = {
  readonly acceptorId: string | null;
  readonly acceptors: Acceptors;
};

const acceptorIsHere = DomainRuleDef.define({
  name: 'acceptorIsHere',
  label: 'Принимающий — организатор или участник полиса',
  description:
    'Принимать может организатор или нынешний участник полиса, который управляет делом; член без этого, ушедший и посторонний — нет.',
  error: ProjectErrors.ACCEPTOR_NOT_IN_POLIS,
  check: ({ acceptorId, acceptors }: AcceptorCtx) =>
    acceptorId === null || acceptors.includes(acceptorId)
      ? ok()
      : ProjectErrors.ACCEPTOR_NOT_IN_POLIS.err({ acceptorId }),
});

/** Из какого приложения меняют дело и кто ведёт полис, что за него отвечает. */
export type SenderCtx = {
  readonly sender: {
    readonly ownerApp?: string;
    /** Имя, которым приложение подписало запрос; нет — не назвалось. */
    readonly app?: string;
  };
};

const sentByPolisOwner = DomainRuleDef.define({
  name: 'sentByPolisOwner',
  label: 'Меняет приложение-хозяин',
  description:
    'Дело меняют только из приложения, которое ведёт управляющий им полис, и командой `polis`; заводят, передают и дают цели свой полис — где оно стоит; вид меняют из хозяина самого полиса. Хозяин не назван — из любого.',
  error: PolisErrors.OWNER_APP_OTHER,
  check: ({ sender: { ownerApp, app } }: SenderCtx) =>
    ownerApp === undefined || isLedFrom(ownerApp, app)
      ? ok()
      : PolisErrors.OWNER_APP_OTHER.err({ ownerApp }),
});

const sentByOwnerOrAgent = DomainRuleDef.define({
  name: 'sentByOwnerOrAgent',
  label: 'Меняет приложение-хозяин или агент',
  description:
    'То же, что `sentByPolisOwner`, но пускает и агента, который действует по поручению человека: дела он ведёт и там, где хозяин назван. День события, `happened`, агент не называет: его знает хозяин.',
  error: PolisErrors.OWNER_APP_OTHER,
  check: (ctx: SenderCtx & { readonly happened?: Happened }) =>
    ctx.sender.app === AGENT && ctx.happened === undefined
      ? ok()
      : sentByPolisOwner.check(ctx),
});

const byPerson = DomainRuleDef.define({
  name: 'byPerson',
  label: 'Делает человек, а не агент',
  description:
    'Агенту по поручению человека это нельзя, назван у полиса хозяин или нет.',
  error: ProjectErrors.BY_PERSON_ONLY,
  check: ({ sender }: { readonly sender: Pick<SenderCtx['sender'], 'app'> }) =>
    sender.app === AGENT ? ProjectErrors.BY_PERSON_ONLY.err() : ok(),
});

const agentInNested = DomainRuleDef.define({
  name: 'agentInNested',
  label: 'Агент — только вложенную цель',
  description:
    'Сам проект, верхнюю цель, меняет и отменяет человек; агенту — только вложенные.',
  error: ProjectErrors.BY_PERSON_ONLY,
  check: ({
    sender: { app },
    project,
  }: SenderCtx & { readonly project: ReadonlyAr<ProjectAr> }) =>
    app === AGENT && project.goalId === undefined
      ? ProjectErrors.BY_PERSON_ONLY.err()
      : ok(),
});

const polisOwnerNamed = DomainRuleDef.define({
  name: 'polisOwnerNamed',
  label: 'День события называет хозяин',
  description:
    'День события, `happened`, принимают, только когда у полиса, который отвечает за дело, назван хозяин.',
  error: PolisErrors.OWNER_APP_ABSENT,
  check: ({
    sender: { ownerApp },
    happened,
  }: SenderCtx & { readonly happened?: Happened }) =>
    happened !== undefined && ownerApp === undefined
      ? PolisErrors.OWNER_APP_ABSENT.err()
      : ok(),
});

export const ProjectRules = RulesDef.define({
  name: 'project',
  label: 'Правила проектов',
  description: 'Допустимость действий при нынешних проектах и составе полиса.',
  rules: {
    idFree,
    sentByPolisOwner,
    sentByOwnerOrAgent,
    byPerson,
    agentInNested,
    polisOwnerNamed,
    ownPolisHere,
    ownPolisIsProject,
    ownPolisFree,
    noOwnPolis,
    polisOpen,
    goalNested,
    goalTop,
    onlyAccepted,
    noGoalsInside,
    outerOpen,
    outerNotSubmitted,
    neighbourHere,
    insideClosed,
    managerIsMember,
    acceptorIsHere,
    nameFree,
  },
});
