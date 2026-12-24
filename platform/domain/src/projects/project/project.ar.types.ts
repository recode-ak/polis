import type { Timestamp } from 'dmg-core';
import type {
  AcceptanceBasis,
  ProjectRecordVo,
  ProjectStanding,
  RecordOf,
  StageState,
  WordsField,
} from './project.state';
import type { Words } from './project-texts';
import type { RepoAddress } from './repo-address';

/** Вход заведения проекта. */
export type CreateProject = {
  readonly uuid: string;
  readonly polisId: string;
  readonly name: string;
  readonly result: string;
  readonly managerId: string;
  /** Нет — проект для себя. */
  readonly customer?: string;
  readonly due?: string;
};

/** Правка проекта: чего нет, то прежнее; `null` — для себя, срок снять. */
export type ChangeProject = {
  readonly name?: string;
  readonly result?: string;
  readonly customer?: string | null;
  readonly due?: string | null;
  readonly reason: string;
};

export type AssignManager = {
  readonly managerId: string;
  readonly reason: string;
};

export type DisconnectRepo = {
  readonly repo: RepoAddress;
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
  readonly reason: string;
};

/** Новый срок стадии; `null` — снять. */
export type MoveStageDue = {
  readonly stage: number;
  readonly due: string | null;
  readonly reason: string;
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

/** Приёмка: какая стадия, с какими словами и с чьих слов. */
export type AcceptStage = {
  readonly stage: number;
  readonly words: string;
  readonly basis: AcceptanceBasis;
};

/** Возврат сданной: какая стадия и что доделать. */
export type ReturnStage = { readonly stage: number; readonly words: string };

/** Исправление: какая запись, какие её слова и новый текст. */
export type CorrectWords = {
  readonly record: number;
  readonly field: WordsField;
  readonly text: string;
};

export type StageSubmission = {
  readonly by: string;
  readonly at: Timestamp;
  readonly ready: Words;
  readonly where: Words;
};

export type StageAcceptance = {
  readonly by: string;
  readonly at: Timestamp;
  readonly words: Words;
  /** Со слов заказчика или своими: так сказал принявший. */
  readonly basis: AcceptanceBasis;
  /** Заказчик на день приёмки; приняли своими — нет. */
  readonly customer: string | undefined;
};

/** Кто и когда начал стадию. */
export type StageStart = { readonly by: string; readonly at: Timestamp };

/** Последний возврат стадии и сколько их было. */
export type StageReturn = {
  readonly times: number;
  readonly by: string;
  readonly at: Timestamp;
  /** Что доделать. */
  readonly words: Words;
};

/** Кто начал и что вернули: и у той, что в плане, и у ушедшей. */
type StagePath = {
  /** Возврат его не меняет. */
  readonly started?: StageStart;
  /** Остаётся и после новой сдачи и приёмки. */
  readonly returned?: StageReturn;
};

/** Что стадия обещает и к какому дню: и у той, что в плане, и у ушедшей. */
type StagePromise = {
  readonly stage: number;
  readonly name: string;
  readonly result: string;
  readonly check: string;
  readonly due: string | undefined;
  /** Первый названный срок: остаётся, даже когда срок сняли. */
  readonly firstDue: string | undefined;
  /** День последней правки текста. */
  readonly changedAt?: Timestamp;
  /** Из какой стадии выделена. */
  readonly splitFrom?: number;
};

/** Стадия сейчас. */
export type ProjectStage = StagePromise &
  StagePath & {
    readonly state: StageState;
    /** Есть, пока стадия сдана или принята; вернули — уходит. */
    readonly submission?: StageSubmission;
    readonly acceptance?: StageAcceptance;
  };

/** Стадия, которая ушла из плана: кто, когда и почему. */
export type DroppedStage = StagePromise &
  StagePath & {
    readonly state: 'removed' | 'split';
    readonly by: string;
    readonly at: Timestamp;
    readonly reason: Words;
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

/** Репозиторий проекта: кто его подключил и когда. */
export type ConnectedRepo = {
  readonly repo: string;
  readonly by: string;
  readonly at: Timestamp;
};

/** Кто и когда закрыл проект; причина — у остановленного. */
export type ProjectClosing = {
  readonly by: string;
  readonly at: Timestamp;
  readonly reason?: Words;
};

/** Проект без плана: то, что говорят о нём записи не о стадиях. */
export type ProjectNow = {
  readonly name: string;
  readonly result: string;
  /** День последней правки результата; имя и срок не в счёт. */
  readonly resultChangedAt: Timestamp | undefined;
  /** Нет — проект для себя. */
  readonly customer: string | undefined;
  readonly managerId: string;
  readonly due: string | undefined;
  /** Первый названный срок: остаётся, даже когда срок сняли. */
  readonly firstDue: string | undefined;
  /** Переносы срока проекта; назвать впервые — не перенос. */
  readonly dueMoves: number;
  readonly repos: readonly ConnectedRepo[];
  readonly state: ProjectStanding;
  readonly closed: ProjectClosing | undefined;
};

/** Ближайший срок среди стадий, которые ещё не приняты. */
export type NextDue = Pick<StagePromise, 'stage' | 'name' | 'firstDue'> & {
  readonly due: string;
};

/** Проект строкой списка. */
export type ProjectSummary = Omit<
  ProjectNow,
  'result' | 'resultChangedAt' | 'repos'
> & {
  readonly projectId: string;
  readonly since: Timestamp;
  readonly progress: ProjectProgress;
  readonly nextDue: NextDue | undefined;
  readonly lastMoveAt: Timestamp | undefined;
  readonly lastAcceptedAt: Timestamp | undefined;
};

/** Проект сейчас. */
export type ProjectDetails = ProjectNow & {
  readonly projectId: string;
  readonly polisId: string;
  readonly since: Timestamp;
  readonly progress: ProjectProgress;
  readonly lastMoveAt: Timestamp | undefined;
  readonly lastAcceptedAt: Timestamp | undefined;
  readonly stages: readonly ProjectStage[];
  /** Ушедшие из плана, в порядке ухода. */
  readonly dropped: readonly DroppedStage[];
};

/** Запись, где слова — с прежними редакциями. */
type Worded<K extends ProjectRecordVo['kind'], F extends WordsField> = Omit<
  RecordOf<K>,
  F
> &
  Record<F, Words>;

/** Запись истории для чтения: слова — нынешние, рядом с переменой — `was`. */
export type ProjectHistoryRecord =
  | RecordOf<'created'>
  | (Worded<'changed', 'reason'> & {
      was: Pick<RecordOf<'changed'>, 'name' | 'result' | 'customer' | 'due'>;
    })
  | (Worded<'managerAssigned', 'reason'> & { was: { managerId: string } })
  | RecordOf<'stageAdded'>
  | RecordOf<'stageStarted'>
  | (Worded<'stageChanged', 'reason'> & {
      was: { name?: string; result?: string; check?: string };
    })
  | (Omit<Worded<'stageDueMoved', 'reason'>, 'due'> & {
      due?: string;
      was: { due?: string };
    })
  | Worded<'stageSplit', 'reason'>
  | Worded<'stageRemoved', 'reason'>
  | Worded<'stageSubmitted', 'ready' | 'where'>
  | Worded<'stageAccepted', 'words'>
  | Worded<'stageReturned', 'words'>
  | RecordOf<'repoConnected'>
  | Worded<'repoDisconnected', 'reason'>
  | RecordOf<'completed'>
  | Worded<'stopped', 'reason'>
  | (RecordOf<'wordsCorrected'> & { was: { text: string } });
