import { type Happened, isLedFrom } from '@polis/kernel';
import { DomainRuleDef, ok, type ReadonlyAr, RulesDef } from 'dmg-core';
import { PolisErrors } from '../../polis/contract';
import type { TaskAr } from '../task/task.ar';
import type { Acceptors } from './company';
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
  /** Дела, что стоят в полисе. */
  readonly within: readonly ReadonlyAr<ProjectAr>[];
  /** Задачи полиса, который управляет делом, и чужих целей тоже. */
  readonly tasks: readonly ReadonlyAr<TaskAr>[];
};

const insideClosed = DomainRuleDef.define({
  name: 'insideClosed',
  label: 'Внутри дела всё закрыто',
  description:
    'У цели закрыты её задачи; у проекта — дела, полисы и задачи прямо внутри своего полиса. Закрытое дело внутреннего уже не держит.',
  error: ProjectErrors.INSIDE_OPEN,
  check: ({ project, inside, within, tasks }: InsideCtx) => {
    const { uuid: projectId, ownPolisId, isOpen } = project;
    // Закрытому откажет оно само: полис его мог сменить вид и работать дальше.
    if (!isOpen) return ok();
    const isGoal = ownPolisId === undefined;
    const open = isGoal ? [] : within.filter(({ isOpen }) => isOpen);
    const projects = open.map(({ uuid, name }) => ({ projectId: uuid, name }));
    // Полис с открытым делом закроется вместе с ним: дело уже названо.
    const polises = inside
      .filter(({ parentId, closed }) => parentId === ownPolisId && !closed)
      .filter(({ polisId }) => !open.some((one) => one.ownPolisId === polisId))
      .map(({ polisId, name }) => ({ polisId, name }));
    // Так и задача открытой цели: внутри неё, а цель уже названа.
    const named = tasks
      .filter(({ isOpen }) => isOpen)
      .filter(({ goalId }) =>
        isGoal
          ? goalId === projectId
          : !open.some(({ uuid }) => uuid === goalId),
      )
      .map(({ uuid, text, app, doerIds }) => ({
        // Кого звать и куда, говорит сам отказ: спрашивать ещё раз не надо.
        ...{ taskId: uuid, text, personIds: [...doerIds] },
        ...(app && { app }),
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
  readonly others: readonly ReadonlyAr<ProjectAr>[];
};

const nameFree = DomainRuleDef.define({
  name: 'nameFree',
  label: 'Имя свободно в полисе',
  description:
    'Имени нет и не было ни у одного другого проекта этого полиса, и у закрытого; регистр и лишние пробелы не в счёт. Своё прежнее дело, закрытое сменой вида того же полиса, не в счёт. У проектов других полисов имя может быть таким же.',
  error: ProjectErrors.NAME_TAKEN,
  check: ({ name, ownPolisId, others }: ProjectNameCtx) =>
    name !== undefined &&
    others.some(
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
    polisOwnerNamed,
    ownPolisHere,
    ownPolisIsProject,
    ownPolisFree,
    noOwnPolis,
    polisOpen,
    insideClosed,
    managerIsMember,
    acceptorIsHere,
    nameFree,
  },
});
