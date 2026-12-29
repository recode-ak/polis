import type { Happened, Words } from '@polis/kernel';
import type { Timestamp } from 'dmg-core';
import type { Acceptors } from './company';
import type {
  AcceptanceBasis,
  GoalStep,
  NestedVo,
  ProjectState,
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

/** Чьё это решение: своё или со слов заказчика и кто из его людей сказал. */
export type Decision = {
  readonly basis?: AcceptanceBasis;
  readonly saidBy?: string;
};

/** Сдача вложенной цели: что готово и где посмотреть. */
export type SubmitGoal = { readonly ready: string; readonly where: string };

/** Приёмка вложенной цели: слова и с чьих слов. */
export type AcceptGoal = Decision & {
  readonly words: string;
  readonly basis: AcceptanceBasis;
};

/** Возврат вложенной цели: что доделать и с чьих слов. */
export type ReturnGoal = Decision & { readonly words: string };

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

/** Проект строкой списка. */
export type ProjectSummary = Pick<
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
};

/** Вложенная цель сейчас, какой её знает она сама; внешние — дело `GoalTree`. */
export type NestedGoal = Pick<
  ProjectSummary,
  'projectId' | 'name' | 'due' | 'firstDue' | 'dueMoves' | 'since' | 'closed'
> &
  Pick<ProjectState, 'result' | 'state' | 'happened'> &
  Pick<NestedVo, 'goalId' | 'check'> & {
    readonly managerId: string;
    readonly step: GoalStep | 'accepted' | 'done';
    readonly submission?: Shown<NestedVo['submission']>;
    readonly returned?: Shown<NestedVo['returned']>;
    readonly acceptance?: NonNullable<NestedVo['acceptance']> & {
      readonly by: string;
      readonly at: Timestamp;
      readonly words: Words;
    };
  };

/** Проект сейчас. */
export type ProjectDetails = ProjectSummary &
  Pick<ProjectState, 'polisId' | 'result' | 'resultChangedAt' | 'happened'>;
