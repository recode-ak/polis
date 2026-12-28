import type { Happened } from '@polis/kernel';
import type { Timestamp } from 'dmg-core';
import type { Acceptors } from './company';
import type {
  AcceptanceBasis,
  DroppedStageVo,
  GoalStep,
  NestedVo,
  ProjectState,
  StageVo,
  WordsField,
} from './project.state';

/** Вход заведения проекта. */
export type CreateProject = {
  readonly uuid: string;
  readonly polisId: string;
  readonly name: string;
  readonly result: string;
  /** Кто ведёт; у проекта со своим полисом — руководитель полиса на этот день. */
  readonly managerId: string;
  /** Нет — это цель. */
  readonly ownPolisId?: string;
  /** Нет — проект для себя. */
  readonly customer?: string;
  readonly due?: string;
  /** Цель сразу в «Текущие»; нет — в «Дела». */
  readonly current?: true;
  /** Задача, которая стала этой целью; остаётся только в записи истории. */
  readonly fromTask?: { readonly taskId: string; readonly text: string };
  /** Прошлое переносят: когда завели на самом деле. */
  readonly happened?: Happened;
  /** Место внутри другой цели; нет — верхняя. */
  readonly inside?: InsideGoal;
};

/** Другая цель, какой её зовут сейчас: имя остаётся в записи. */
type NamedGoal = { readonly projectId: string; readonly name: string };

/** Куда встаёт вложенная; место считает `GoalTree`. */
export type InsideGoal = {
  readonly goal: NamedGoal;
  readonly order: number;
  /** Нет — как проверить, не сказано. */
  readonly check?: string;
  /** Соседняя, перед которой встать; нет — в конец. */
  readonly before?: NamedGoal;
};

/** Правка проекта: чего нет, то прежнее; `null` — для себя, срок снять. */
export type ChangeProject = {
  readonly name?: string;
  readonly result?: string;
  readonly customer?: string | null;
  readonly due?: string | null;
  /** Как проверить вложенную; у верхней этого нет. */
  readonly check?: string | null;
  /** Без неё срок не перенести и не снять. */
  readonly reason?: string;
};

/** Передача: какому полису и почему; имена — на день передачи. */
export type TransferProject = {
  readonly polis: { readonly polisId: string; readonly name: string };
  /** Имя полиса, где проект сейчас. */
  readonly fromName: string;
  readonly reason: string;
  /** Кто вправе принимать в новом полисе. */
  readonly acceptors: Acceptors;
};

export type AssignManager = {
  readonly managerId: string;
  readonly reason: string;
};

/** Свой полис для цели; кто его ведёт и кто в нём вправе принимать. */
export type GiveOwnPolis = {
  readonly ownPolis: { readonly polisId: string; readonly name: string };
  readonly managerId: string;
  readonly reason: string;
  readonly acceptors: Acceptors;
};

/** Кто будет принимать; `null` — снять. */
export type AssignAcceptor = {
  readonly acceptorId: string | null;
  readonly reason: string;
};

/** Новая стадия: что будет готово и где она в плане. */
export type AddStage = {
  readonly name: string;
  readonly result: string;
  readonly check: string;
  readonly due?: string;
  /** Номер стадии, перед которой встать; нет — в конец. */
  readonly before?: number;
};

/** Новый текст стадии: чего нет, то прежнее. */
export type ChangeStage = {
  readonly stage: number;
  readonly name?: string;
  readonly result?: string;
  readonly check?: string;
  readonly reason?: string;
};

/** Новый срок стадии; `null` — снять. */
export type MoveStageDue = {
  readonly stage: number;
  readonly due: string | null;
  /** Можно не назвать, только если срока ещё не было. */
  readonly reason?: string;
};

/** Часть разделённой стадии: срок и место ей достаются от прежней. */
export type StagePart = Pick<AddStage, 'name' | 'result' | 'check'>;

export type SplitStage = {
  readonly stage: number;
  readonly parts: readonly StagePart[];
  readonly reason: string;
};

export type RemoveStage = { readonly stage: number; readonly reason: string };

/** Сдача: что готово и где посмотреть. */
export type SubmitStage = {
  readonly stage: number;
  readonly ready: string;
  readonly where: string;
};

/** Чьё это решение: своё или со слов заказчика и кто из его людей сказал. */
export type Decision = {
  readonly basis?: AcceptanceBasis;
  readonly saidBy?: string;
};

/** Приёмка: какая стадия, с какими словами и с чьих слов. */
export type AcceptStage = Decision & {
  readonly stage: number;
  readonly words: string;
  readonly basis: AcceptanceBasis;
};

/** Возврат сданной: какая стадия, что доделать и с чьих слов. */
export type ReturnStage = Decision & {
  readonly stage: number;
  readonly words: string;
};

/** Сдача вложенной цели: что готово и где посмотреть. */
export type SubmitGoal = Omit<SubmitStage, 'stage'>;

/** Приёмка вложенной цели: слова и с чьих слов. */
export type AcceptGoal = Omit<AcceptStage, 'stage'>;

/** Возврат вложенной цели: что доделать и с чьих слов. */
export type ReturnGoal = Omit<ReturnStage, 'stage'>;

/** Чьё решение по делу: названный принимающий и заказчик; у вложенной их даёт `GoalTree`. */
export type Deciders = {
  readonly acceptorId?: string | undefined;
  readonly customer?: string | undefined;
};

/** Исправление: какая запись, какие её слова, что в них сейчас и новый текст. */
export type CorrectWords = {
  readonly record: number;
  readonly field: WordsField;
  /** Нет — у записи таких слов не бывает или их не назвали. */
  readonly was: string | undefined;
  readonly text: string;
};

/** Сказанное, каким его видят: номер записи — дело самого проекта. */
type Shown<S> = Omit<NonNullable<S>, 'record'>;

/** Стадия сейчас. */
export type ProjectStage = Omit<
  StageVo,
  'returned' | 'submission' | 'acceptance'
> & {
  readonly returned?: Shown<StageVo['returned']>;
  readonly submission?: Shown<StageVo['submission']>;
  readonly acceptance?: Shown<StageVo['acceptance']>;
};

/** Стадия, которая ушла из плана: кто, когда и почему. */
export type DroppedStage = Omit<DroppedStageVo, 'record' | 'returned'> & {
  readonly returned?: Shown<DroppedStageVo['returned']>;
};

/** Счёт стадий плана по состояниям и счёт перемен плана. */
export type ProjectProgress = {
  readonly accepted: number;
  readonly total: number;
  readonly submitted: number;
  readonly started: number;
  /** Добавлено после начала первой стадии; части разделённых не в счёт. */
  readonly addedAfterStart: number;
  readonly removed: number;
  readonly split: number;
  /** Переносы срока у всех стадий, и ушедших из плана. */
  readonly dueMoves: number;
};

/** Ближайший срок среди стадий, которые ещё не приняты. */
export type NextDue = Pick<StageVo, 'stage' | 'name' | 'firstDue'> & {
  readonly due: string;
};

/** Что о проекте говорят и список, и он сам. */
type ProjectHeading = Pick<
  ProjectState,
  | 'name'
  | 'ownPolisId'
  | 'current'
  | 'customer'
  | 'managerId'
  | 'acceptorId'
  | 'due'
  | 'firstDue'
  | 'dueMoves'
  | 'state'
> & {
  readonly projectId: string;
  readonly since: Timestamp;
  readonly closed: Shown<ProjectState['closed']> | undefined;
  readonly progress: ProjectProgress;
  readonly lastMoveAt: Timestamp | undefined;
  readonly lastAcceptedAt: Timestamp | undefined;
};

/** Вложенная цель сейчас, какой её знает она сама; внешние — дело `GoalTree`. */
export type NestedGoal = Pick<
  ProjectHeading,
  'projectId' | 'name' | 'due' | 'firstDue' | 'dueMoves' | 'since' | 'closed'
> &
  Pick<ProjectState, 'result' | 'state' | 'happened'> &
  Pick<NestedVo, 'goalId' | 'check'> & {
    readonly managerId: string;
    readonly step: GoalStep | 'accepted' | 'done';
    readonly submission?: Shown<NestedVo['submission']>;
    readonly returned?: Shown<NestedVo['returned']>;
    readonly acceptance?: NonNullable<NestedVo['acceptance']> &
      Pick<Shown<StageVo['acceptance']>, 'by' | 'at' | 'words'>;
  };

/** Проект строкой списка. */
export type ProjectSummary = ProjectHeading & {
  readonly nextDue: NextDue | undefined;
};

/** Проект сейчас. */
export type ProjectDetails = ProjectHeading &
  Pick<ProjectState, 'polisId' | 'result' | 'resultChangedAt'> & {
    readonly stages: readonly ProjectStage[];
    /** Ушедшие из плана, в порядке ухода. */
    readonly dropped: readonly DroppedStage[];
  };
