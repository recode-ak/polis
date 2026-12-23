import type { Timestamp } from 'dmg-core';
import type { StageState } from './project.state';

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

/** Новая стадия: что будет готово и где она в плане. */
export type AddStage = {
  readonly name: string;
  readonly result: string;
  readonly check: string;
  readonly due?: string;
  /** Номер стадии, перед которой встать; нет — в конец. */
  readonly before?: number;
};

/** Сдача: что готово и где посмотреть. */
export type SubmitStage = {
  readonly stage: number;
  readonly ready: string;
  readonly where: string;
};

/** Приёмка: какая стадия и с какими словами. */
export type AcceptStage = { readonly stage: number; readonly words: string };

/** Слова записи и день, когда их написали. */
export type Words = { readonly text: string; readonly at: Timestamp };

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
  /** Со слов заказчика или своими. */
  readonly basis: 'customer' | 'own';
  /** Заказчик на день приёмки. */
  readonly customer: string | undefined;
};

/** Стадия сейчас. */
export type ProjectStage = {
  readonly stage: number;
  readonly name: string;
  readonly result: string;
  readonly check: string;
  readonly state: StageState;
  readonly due: string | undefined;
  readonly submission?: StageSubmission;
  readonly acceptance?: StageAcceptance;
};

/** Счёт стадий плана по состояниям. */
export type ProjectProgress = {
  readonly accepted: number;
  readonly total: number;
  readonly submitted: number;
  readonly started: number;
};

/** Проект сейчас. */
export type ProjectDetails = {
  readonly projectId: string;
  readonly polisId: string;
  readonly name: string;
  readonly result: string;
  readonly since: Timestamp;
  readonly customer: string | undefined;
  readonly managerId: string;
  readonly due: string | undefined;
  readonly progress: ProjectProgress;
  readonly lastMoveAt: Timestamp | undefined;
  readonly lastAcceptedAt: Timestamp | undefined;
  readonly stages: readonly ProjectStage[];
};
